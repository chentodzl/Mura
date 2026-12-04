// "Reset bar": puts one bar back to how Murora read it when checking started (with
// its own fixes), after the player's changes went wrong. Clef and rest-count fixes
// are made to that starting copy too, so a reset never undoes them.

import { measures, parts, timeAt } from './scoreEdit'

const measureText = (doc: Document, partIndex: number, bar: number) => {
  const measure = measures(parts(doc)[partIndex])[bar - 1]
  return measure ? new XMLSerializer().serializeToString(measure) : ''
}

/** Whether the bar is still as Murora read it, in every part. */
export function barMatches(doc: Document, start: Document, bar: number): boolean {
  return parts(doc).every((_, partIndex) => measureText(doc, partIndex, bar) === measureText(start, partIndex, bar))
}

/**
 * Copies the bar from the starting music into the document, in every part. A length
 * change may have written the part in smaller steps since, so the copied bar's
 * lengths are scaled to match.
 */
export function resetBar(doc: Document, start: Document, bar: number) {
  parts(doc).forEach((part, partIndex) => {
    const now = measures(part)[bar - 1]
    const startPart = parts(start)[partIndex]
    const was = startPart ? measures(startPart)[bar - 1] : undefined
    if (!now || !was) return
    const factor = timeAt(part, bar - 1).divisions / timeAt(startPart, bar - 1).divisions
    const copy = doc.importNode(was, true) as Element
    if (factor !== 1) {
      for (const element of Array.from(copy.getElementsByTagName('duration'))) {
        element.textContent = String(Number(element.textContent) * factor)
      }
      for (const element of Array.from(copy.getElementsByTagName('divisions'))) {
        element.textContent = String(Number(element.textContent) * factor)
      }
    }
    now.replaceWith(copy)
  })
}
