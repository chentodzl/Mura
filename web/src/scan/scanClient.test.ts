import { afterEach, describe, expect, it, vi } from 'vitest'
import { SCAN_URL, ScanError, scanPage } from './scanClient'

function answer(status: number, body = '') {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status })))
}

async function errorKind(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e)
  return error instanceof ScanError ? error.kind : error
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('scanPage', () => {
  const page = new Blob(['jpeg bytes'], { type: 'image/jpeg' })

  it('posts the page image and returns the MusicXML', async () => {
    answer(200, '<score-partwise/>')
    await expect(scanPage(page)).resolves.toBe('<score-partwise/>')
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe(SCAN_URL)
    expect(init).toMatchObject({ method: 'POST', body: page })
    expect(init?.headers).toEqual({ 'Content-Type': 'image/jpeg' })
  })

  it('uses the local dev scanner unless an address is set', () => {
    expect(SCAN_URL).toBe('/api/scan')
  })

  it('tells "no music on this page" apart from other problems', async () => {
    answer(422)
    expect(await errorKind(scanPage(page))).toBe('no-music')
    answer(503)
    expect(await errorKind(scanPage(page))).toBe('unavailable')
    answer(404)
    expect(await errorKind(scanPage(page))).toBe('unavailable')
    answer(500)
    expect(await errorKind(scanPage(page))).toBe('failed')
  })

  it('says unavailable when the scanner cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await errorKind(scanPage(page))).toBe('unavailable')
  })

  it('passes cancelling through as it is', async () => {
    const controller = new AbortController()
    controller.abort()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')))
    const error = await scanPage(page, controller.signal).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(DOMException)
  })
})
