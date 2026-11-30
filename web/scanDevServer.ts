// A stand-in for the scanning server, for local development only.
//
// The real scanner will run homr on Modal. Until then, the Vite dev server answers
// POST /api/scan by running homr on this computer (the pinned copy in
// experiments/homr-test/.venv). It takes and returns exactly what the Modal one
// will, so the app only needs a different address later (VITE_SCAN_URL).
//
//   Request:  POST /api/scan, body = one page image (JPEG or PNG)
//   200:      the page as MusicXML
//   422:      {"error": "no-music"}     homr found no music on the page
//   503:      {"error": "unavailable"}  homr isn't set up here
//   500:      {"error": "failed"}       anything else
//
// The image is written to a temporary folder, read, and deleted straight away:
// Murora never keeps uploaded pages.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Plugin } from 'vite'

export const SCAN_PATH = '/api/scan'
const MAX_UPLOAD_BYTES = 40 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000
// homr's messages when a page has no music it can read
const NO_MUSIC_MESSAGES = ['No noteheads or clefs found', 'No staffs found']

export const DEFAULT_HOMR_BIN = path.resolve(
  import.meta.dirname,
  '../experiments/homr-test/.venv/bin/homr',
)

type Options = { homrBin?: string; timeoutMs?: number }
type Next = (error?: unknown) => void

function sendJson(res: ServerResponse, status: number, body: object) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_UPLOAD_BYTES) {
        reject(new Error('too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function extensionFor(contentType: string | undefined): string {
  return contentType?.includes('png') ? '.png' : '.jpg'
}

function runHomr(homrBin: string, image: string, timeoutMs: number) {
  return new Promise<{ code: number | null; stderr: string }>((resolve) => {
    const child = spawn(homrBin, [image], { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    // Too slow: stop homr and answer now, without waiting for it to wind down
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve({ code: null, stderr })
    }, timeoutMs)
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: null, stderr: String(error) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, stderr })
    })
  })
}

export function createScanHandler(options: Options = {}) {
  const homrBin = options.homrBin ?? DEFAULT_HOMR_BIN
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  // One page at a time: homr uses every CPU core already
  let queue: Promise<unknown> = Promise.resolve()

  async function scan(req: IncomingMessage, res: ServerResponse) {
    if (!existsSync(homrBin)) {
      sendJson(res, 503, { error: 'unavailable' })
      return
    }
    let body: Buffer
    try {
      body = await readBody(req)
    } catch {
      sendJson(res, 413, { error: 'failed' })
      return
    }
    if (body.length === 0) {
      sendJson(res, 400, { error: 'failed' })
      return
    }
    // Read the result, then delete the page before answering: nothing is kept
    const folder = await mkdtemp(path.join(tmpdir(), 'murora-scan-'))
    let musicxml: Buffer | null = null
    let stderr = ''
    try {
      const image = path.join(folder, `page${extensionFor(req.headers['content-type'])}`)
      await writeFile(image, body)
      const result = await runHomr(homrBin, image, timeoutMs)
      stderr = result.stderr
      const output = path.join(folder, 'page.musicxml')
      if (result.code === 0 && existsSync(output)) musicxml = await readFile(output)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }

    if (musicxml) {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/vnd.recordare.musicxml+xml')
      res.end(musicxml)
    } else if (NO_MUSIC_MESSAGES.some((message) => stderr.includes(message))) {
      sendJson(res, 422, { error: 'no-music' })
    } else {
      sendJson(res, 500, { error: 'failed' })
    }
  }

  return (req: IncomingMessage, res: ServerResponse, next: Next) => {
    if (req.method !== 'POST' || req.url?.split('?')[0] !== SCAN_PATH) {
      next()
      return
    }
    const job = queue.then(() => scan(req, res))
    queue = job.catch(() => undefined)
    job.catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'failed' })
    })
  }
}

// Only during `npm run dev`: a built site has no scanner until Modal is set up
export function scanDevServer(): Plugin {
  return {
    name: 'murora-scan-dev-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(createScanHandler())
    },
  }
}
