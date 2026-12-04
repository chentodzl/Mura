// What the review screen is working on, so leaving it (Back) and coming back keeps
// every fix, and so the finished sheet carries the bar checks.

import { fixSixteenths, type AutoFix } from './autoFix'
import { writeBarChecks, type BarChecks } from './barChecks'
import { buildItems, startingChecks, type ReviewItem, type ReviewScope } from './reviewItems'
import { parseScore, serializeScore } from './scoreEdit'

export type ReviewState = {
  xml: string
  items: ReviewItem[]
  done: string[] // ids of items the player has checked
  checks: BarChecks
  murorasChoice: number[] // bars still at the level Murora picked (labelled "Set by Murora")
  scope?: ReviewScope // the group being stepped through (all items when not set)
  autoFixed?: AutoFix[] // bars Murora fixed itself, each one undoable
  // The music as Murora read it, with its own fixes, for "Reset bar". Clef and rest-count
  // fixes are made to it too, so a reset never undoes them.
  start?: { xml: string; autoFixed: AutoFix[] }
}

/** Starts checking: Murora first fixes the 16ths read as 32nds that it safely can. */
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
    murorasChoice: [...checks.bars.keys()],
    autoFixed,
    start: { xml: fixed, autoFixed },
  }
}

/** The sheet to practise from: the fixed music with the bar checks saved inside. */
export function finishReview(state: ReviewState, name: string): File {
  const doc = parseScore(state.xml)
  writeBarChecks(doc, state.checks)
  return new File([serializeScore(doc)], `${name}.musicxml`, {
    type: 'application/vnd.recordare.musicxml+xml',
  })
}
