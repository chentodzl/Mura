// The name an exported sheet is saved under (see ExportButton.tsx)

export const EXTENSION = '.musicxml'

/** A safe file name from what the player typed (undefined if nothing is left). */
export function exportName(typed: string): string | undefined {
  const name = typed
    .trim()
    .replace(/\.musicxml$/i, '') // typed with the ending already
    .replace(/[\\/:*?"<>|]/g, '-') // characters Mac or Windows don't allow
    .trim()
  return name ? name + EXTENSION : undefined
}
