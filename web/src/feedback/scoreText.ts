// The MusicXML text of a sheet file. A .mxl file is a zip with the MusicXML inside,
// so it's unzipped first (OSMD reads .mxl on its own, but feedback needs the text).

import JSZip from 'jszip'

const ZIP_START = [0x50, 0x4b] // "PK", how every zip file begins

/** Where a .mxl file's container says the music is (its "rootfile"). */
function rootfilePath(container: string): string | null {
  const doc = new DOMParser().parseFromString(container, 'application/xml')
  return doc.getElementsByTagName('rootfile')[0]?.getAttribute('full-path') ?? null
}

/** Reads a sheet's MusicXML, unzipping it if needed. Judged by its bytes, not its name. */
export async function readScoreText(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== ZIP_START[0] || bytes[1] !== ZIP_START[1]) {
    return new TextDecoder().decode(bytes)
  }
  const zip = await JSZip.loadAsync(bytes)
  const container = await zip.file('META-INF/container.xml')?.async('string')
  const path = container ? rootfilePath(container) : null
  const music =
    (path ? zip.file(path) : null) ??
    zip.file(/\.(xml|musicxml)$/i).find((entry) => !entry.name.startsWith('META-INF/'))
  if (!music) throw new Error('No music found in this .mxl file')
  return music.async('string')
}
