// Sends one page image to the scanner and gets the page back as MusicXML.
// During `npm run dev` the scanner runs on this computer (web/scanDevServer.ts).
// Later it will be on Modal: set VITE_SCAN_URL to its address.

export const SCAN_URL: string = import.meta.env.VITE_SCAN_URL ?? '/api/scan'

/** no-music: the page has no music homr can read. unavailable: no scanner to reach. */
export type ScanErrorKind = 'no-music' | 'unavailable' | 'failed'

export class ScanError extends Error {
  readonly kind: ScanErrorKind
  constructor(kind: ScanErrorKind) {
    super(kind)
    this.kind = kind
  }
}

export type ScanPage = (image: Blob, signal?: AbortSignal) => Promise<string>

export const scanPage: ScanPage = async (image, signal) => {
  let response: Response
  try {
    response = await fetch(SCAN_URL, {
      method: 'POST',
      body: image,
      headers: { 'Content-Type': image.type || 'image/jpeg' },
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ScanError('unavailable')
  }
  if (response.ok) return response.text()
  if (response.status === 422) throw new ScanError('no-music')
  if (response.status === 404 || response.status === 503) throw new ScanError('unavailable')
  throw new ScanError('failed')
}
