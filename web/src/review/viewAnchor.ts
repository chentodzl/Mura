// Keeps the player's place when switching between the scanned music and the original
// pages: the bar at the top of the screen in one view lands at the same height in
// the other, whichever bar is selected.

import type { MutableRefObject } from 'react'

/** A bar and its top edge, in pixels from the top of the window. */
export type Anchor = { bar: number; y: number }

/** Where a bar sits on screen right now, in pixels from the top of the window. */
export type BarPlace = { bar: number; top: number; bottom: number }

/** Lets the view on screen say which bar is at the top, just before the switch. */
export type TopBarReader = MutableRefObject<(() => Anchor | null) | null>

// The top bar (Close, the title) covers this much of the window
const COVERED = 80

/** The first bar the player can see: the earliest one not hidden above the screen. */
export function topBar(places: BarPlace[]): Anchor | null {
  let best: BarPlace | null = null
  for (const place of places) {
    if (place.bottom > COVERED && (!best || place.bar < best.bar)) best = place
  }
  return best ? { bar: best.bar, y: best.top } : null
}

/**
 * How far to scroll so the anchor's bar sits where it was. A bar the original page
 * has no box for uses the nearest bar that has one.
 */
export function scrollToAnchor(anchor: Anchor, places: BarPlace[]): number | null {
  let best: BarPlace | null = null
  for (const place of places) {
    if (!best || Math.abs(place.bar - anchor.bar) < Math.abs(best.bar - anchor.bar)) best = place
  }
  return best ? best.top - anchor.y : null
}
