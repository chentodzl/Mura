// What the review screen is working on, so leaving it (Back) and coming back keeps
// every fix, and so the finished sheet carries the bar checks.

import { fixSixteenths, type AutoFix } from './autoFix'
import { readBarChecks, writeBarChecks, type BarChecks } from './barChecks'
import { buildItems, startingChecks, type ReviewItem, type ReviewScope } from './reviewItems'
import { parseScore, serializeScore } from './scoreEdit'

export type ReviewState = {
  xml: string
  items: ReviewItem[]
  done: string[] // ids of items the player has checked
  checks: BarChecks
  murasChoice: number[] // bars still at the level Mura picked (labelled "Set by Mura")
  scope?: ReviewScope // the group being stepped through (all items when not set)
  autoFixed?: AutoFix[] // bars Mura fixed itself, each one undoable
  // The music as Mura read it, with its own fixes, for "Reset bar". Clef and rest-count
  // fixes are made to it too, so a reset never undoes them.
  start?: { xml: string; autoFixed: AutoFix[] }
}

/** Starts checking: Mura first fixes the 16ths read as 32nds that it safely can. */
export function startReview(xml: string): ReviewState {
  const doc = parseScore(xml)
  const autoFixed = fixSixteenths(doc)
  const fixed = autoFixed.length ? serializeScore(doc) : xml
  const items = buildItems(fixed, autoFixed.map((fix) => fix.bar))
  const checks = startingChecks(items)
  return {
    xml: fixed,
    items,
    done: [],
    checks,
    murasChoice: [...checks.bars.keys()],
    autoFixed,
    start: { xml: fixed, autoFixed },
  }
}

/**
 * Editing a sheet again from the practice page. A sheet whose checking was saved
 * carries on from it (every fix, Mura's own fixes and how Mura first read it, for
 * Reset bar), looking at every item rather than the group last stepped through. A
 * sheet without it starts from its music: its bar levels, and its bars whose notes
 * still don't add up. Without how Mura first read it, Reset bar goes back to how the
 * bar was before editing.
 */
export function editReview(xml: string, saved?: ReviewState): ReviewState {
  // Checking saved without how Mura first read it (before that was kept) still gets a
  // Reset bar: back to how the bar was before editing
  if (saved) return { ...saved, scope: undefined, start: saved.start ?? { xml: saved.xml, autoFixed: saved.autoFixed ?? [] } }
  const checks = readBarChecks(parseScore(xml))
  const items = buildItems(xml).filter((item) => item.kind === 'rhythm')
  // A bar still checked for pitch only because its notes don't add up was most likely
  // Mura's choice, so it goes back to the piece's level once they do
  const murasChoice = items.map((item) => item.bars[0]).filter((bar) => checks.bars.get(bar) === 'pitch-only')
  // How Mura first read it isn't known, so Reset bar goes back to how it was before editing
  return { xml, items, done: [], checks, murasChoice, autoFixed: [], start: { xml, autoFixed: [] } }
}

/** The sheet to practise from: the fixed music with the bar checks saved inside. */
export function finishReview(state: ReviewState, name: string): File {
  const doc = parseScore(state.xml)
  writeBarChecks(doc, state.checks)
  return new File([serializeScore(doc)], `${name}.musicxml`, {
    type: 'application/vnd.recordare.musicxml+xml',
  })
}
