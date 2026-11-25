// The file types Murora can show. PDFs and photos need scanning, which comes later.
export const SHEET_FILE_TYPES = ['.musicxml', '.xml', '.mxl']

export function isSheetFile(fileName: string): boolean {
  const name = fileName.toLowerCase()
  return SHEET_FILE_TYPES.some((type) => name.endsWith(type))
}
