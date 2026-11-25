// What kind of music file was opened, judged by its name:
// - musicxml: shown straight away
// - scan: a PDF or photo, which needs scanning (coming later)
// - unknown: anything else
export type SheetFileKind = 'musicxml' | 'scan' | 'unknown'

const MUSICXML_TYPES = ['.musicxml', '.xml', '.mxl']
// .heic/.heif are the photo formats iPhones and iPads often use
const SCAN_TYPES = ['.pdf', '.jpg', '.jpeg', '.png', '.heic', '.heif']

export function sheetFileKind(fileName: string): SheetFileKind {
  const name = fileName.toLowerCase()
  if (MUSICXML_TYPES.some((type) => name.endsWith(type))) return 'musicxml'
  if (SCAN_TYPES.some((type) => name.endsWith(type))) return 'scan'
  return 'unknown'
}
