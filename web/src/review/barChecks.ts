// How strictly Murora checks each bar of a scanned sheet (see logs/required-later.md).
//
// homr reads pitch far more reliably than rhythm, so a bar whose rhythm looks wrong
// can be checked more loosely instead of being fixed by hand. Every level keeps the
// bar's number of beats, so Murora keeps its place in the music.
//
// The settings are saved inside the sheet's MusicXML, in <miscellaneous-field>
// (MusicXML's place for extra information that other apps ignore), so they stay
// with the sheet wherever it goes.

import { children } from './scoreEdit'

export const LEVELS = ['everything', 'pitch-only', 'skip'] as const
export type Level = (typeof LEVELS)[number]

export const LEVEL_NAMES: Record<Level, string> = {
  everything: 'Check everything',
  'pitch-only': 'Pitch only',
  skip: 'Skip this bar',
}

// For the whole-piece choice ("Skip" makes no sense for a whole piece)
export const PIECE_LEVELS: Level[] = ['everything', 'pitch-only']

// "Pitch and tempo" was dropped: it was for bars whose rhythm is wrong, and the tempo
// can't be checked against a wrong rhythm. Sheets saved with it get Pitch only.
const RETIRED: Record<string, Level> = { 'pitch-and-tempo': 'pitch-only' }

export type BarChecks = {
  piece: Level
  bars: Map<number, Level> // only bars set on their own; others follow the piece
}

const BARS_FIELD = 'murora-bar-checks'
const PIECE_FIELD = 'murora-piece-check'

export function isLevel(value: string): value is Level {
  return (LEVELS as readonly string[]).includes(value)
}

/** A level as saved, with retired levels swapped for today's (undefined if unknown). */
export function savedLevel(value: string): Level | undefined {
  return isLevel(value) ? value : RETIRED[value]
}

/** Checks saved before a level was retired, brought up to date. */
export function upgradeChecks(checks: BarChecks): BarChecks {
  const bars = new Map<number, Level>()
  for (const [bar, level] of checks.bars) {
    const now = savedLevel(level)
    if (now) bars.set(bar, now)
  }
  return { piece: savedLevel(checks.piece) ?? 'everything', bars }
}

/** The level a bar is checked at: its own setting, or else the whole piece's. */
export function levelOf(checks: BarChecks, bar: number): Level {
  return checks.bars.get(bar) ?? checks.piece
}

/** Moves bar settings along after bars were added or removed (a rest count was changed). */
export function shiftBars(bars: Map<number, Level>, fromBar: number, change: number) {
  const moved = new Map<number, Level>()
  for (const [bar, level] of bars) moved.set(bar > fromBar ? bar + change : bar, level)
  return moved
}

function miscellaneous(doc: Document): Element {
  const root = doc.documentElement
  let identification = children(root, 'identification')[0]
  if (!identification) {
    identification = doc.createElement('identification')
    // <identification> comes after the title elements and before <defaults> / <part-list>
    const before = Array.from(root.children).find((child) =>
      ['defaults', 'credit', 'part-list'].includes(child.tagName),
    )
    root.insertBefore(identification, before ?? null)
  }
  let misc = children(identification, 'miscellaneous')[0]
  if (!misc) {
    misc = doc.createElement('miscellaneous')
    identification.appendChild(misc)
  }
  return misc
}

function field(misc: Element, name: string) {
  return children(misc, 'miscellaneous-field').find((f) => f.getAttribute('name') === name)
}

/** Saves the settings in the score. Bars at the piece's level aren't written. */
export function writeBarChecks(doc: Document, checks: BarChecks) {
  const misc = miscellaneous(doc)
  const values: [string, string][] = [
    [PIECE_FIELD, checks.piece],
    [
      BARS_FIELD,
      [...checks.bars]
        .filter(([, level]) => level !== checks.piece)
        .sort((a, b) => a[0] - b[0])
        .map(([bar, level]) => `${bar}:${level}`)
        .join(' '),
    ],
  ]
  for (const [name, value] of values) {
    let element = field(misc, name)
    if (!element) {
      element = doc.createElement('miscellaneous-field')
      element.setAttribute('name', name)
      misc.appendChild(element)
    }
    element.textContent = value
  }
}

/** Reads the settings back; a sheet without any is checked fully. */
export function readBarChecks(doc: Document): BarChecks {
  const misc = children(doc.documentElement, 'identification')[0]
    ?.getElementsByTagName('miscellaneous')[0]
  const piece = (misc && field(misc, PIECE_FIELD)?.textContent?.trim()) || 'everything'
  const bars = new Map<number, Level>()
  for (const pair of ((misc && field(misc, BARS_FIELD)?.textContent) || '').split(/\s+/)) {
    const [bar, level] = pair.split(':')
    const known = level && savedLevel(level)
    if (Number(bar) > 0 && known) bars.set(Number(bar), known)
  }
  return { piece: savedLevel(piece) ?? 'everything', bars }
}
