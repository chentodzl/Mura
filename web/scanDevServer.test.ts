// @vitest-environment node
// Tests for the local scanning service, with small shell scripts standing in for homr.

import { chmod, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { SCAN_PATH, createScanHandler } from './scanDevServer.ts'

let server: Server | undefined

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve) ?? resolve(undefined))
  server = undefined
})

// A fake homr: a shell script with the given body. $1 is the image path.
async function fakeHomr(body: string) {
  const folder = await mkdtemp(path.join(tmpdir(), 'fake-homr-'))
  const script = path.join(folder, 'homr')
  await writeFile(script, `#!/bin/sh\n${body}\n`)
  await chmod(script, 0o755)
  return { script, folder }
}

async function start(homrBin: string, timeoutMs?: number) {
  const handler = createScanHandler({ homrBin, timeoutMs })
  server = createServer((req, res) =>
    handler(req, res, () => {
      res.statusCode = 404
      res.end('not here')
    }),
  )
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`
}

function postPage(url: string, body: string = 'fake image bytes', type = 'image/jpeg') {
  return fetch(url + SCAN_PATH, { method: 'POST', body, headers: { 'Content-Type': type } })
}

describe('local scanning service', () => {
  it('returns the MusicXML homr writes next to the page', async () => {
    const { script } = await fakeHomr('echo "<score-partwise/>" > "${1%.*}.musicxml"')
    const res = await postPage(await start(script))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('musicxml')
    expect((await res.text()).trim()).toBe('<score-partwise/>')
  })

  it('keeps the image type so homr can read it', async () => {
    const { script } = await fakeHomr('echo "<got>$(basename "$1")</got>" > "${1%.*}.musicxml"')
    const url = await start(script)
    expect(await (await postPage(url, 'x', 'image/png')).text()).toContain('page.png')
    expect(await (await postPage(url, 'x', 'image/jpeg')).text()).toContain('page.jpg')
  })

  it('deletes the uploaded page afterwards', async () => {
    // The fake records which folder it was given, so the test can look inside after
    const { script, folder } = await fakeHomr(
      `dirname "$1" > "${'$(dirname "$0")'}/used-folder"; echo "<x/>" > "\${1%.*}.musicxml"`,
    )
    await postPage(await start(script))
    const { readFile } = await import('node:fs/promises')
    const used = (await readFile(path.join(folder, 'used-folder'), 'utf8')).trim()
    await expect(readdir(used)).rejects.toThrow()
  })

  it('says no-music when homr finds no music on the page', async () => {
    const { script } = await fakeHomr(
      'echo "An error occurred while processing $1: No noteheads or clefs found" >&2; exit 1',
    )
    const res = await postPage(await start(script))
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ error: 'no-music' })
  })

  it('says failed for other homr errors', async () => {
    const { script } = await fakeHomr('echo "something broke" >&2; exit 1')
    const res = await postPage(await start(script))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'failed' })
  })

  it('says unavailable when homr is not installed', async () => {
    const res = await postPage(await start('/no/such/homr'))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'unavailable' })
  })

  it('gives up on a page that takes too long', async () => {
    const { script } = await fakeHomr('sleep 5')
    const res = await postPage(await start(script, 200))
    expect(res.status).toBe(500)
  })

  it('rejects an empty upload', async () => {
    const { script } = await fakeHomr('exit 0')
    const res = await postPage(await start(script), '')
    expect(res.status).toBe(400)
  })

  it('leaves other requests to the rest of the dev server', async () => {
    const { script } = await fakeHomr('exit 0')
    const url = await start(script)
    expect((await fetch(url + SCAN_PATH)).status).toBe(404) // GET
    expect((await fetch(url + '/other', { method: 'POST', body: 'x' })).status).toBe(404)
  })
})
