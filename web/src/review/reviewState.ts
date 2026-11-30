// What the review screen is working on, so leaving it (Back) and coming back keeps
// every fix, and so the finished sheet carries the bar checks.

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
}

export function startReview(xml: string): ReviewState {
  const items = buildItems(xml)
  const checks = startingChecks(items)
  return { xml, items, done: [], checks, murorasChoice: [...checks.bars.keys()] }
}

/** The sheet to practise from: the fixed music with the bar checks saved inside. */
export function finishReview(state: ReviewState, name: string): File {
  const doc = parseScore(state.xml)
  writeBarChecks(doc, state.checks)
  return new File([serializeScore(doc)], `${name}.musicxml`, {
    type: 'application/vnd.recordare.musicxml+xml',
  })
}
