// Real playing: tenor sax recordings of three scanned sheets (Jayden Simple, Normal and
// Hard), checked against homr's reading of the same sheets.
//
// The recordings and sheets stay on this computer (they're a friend's, and often
// copyrighted), so these tests only run where they exist: `tenor sax testing/` and
// `music sheet testing/homr results/` in the project folder.
//
// Timing isn't checked yet (that needs matching, the next step): only that the notes
// found follow the sheet's notes in order. The scans have their own mistakes (Jayden
// Normal's first bars are in the wrong clef, and homr doesn't read Hard's trill), so
// 100% isn't expected. The limits are today's results, so tuning can only make them
// better. Results before fixing octave slips (2026-12-08): Normal 84% / 87%, Hard 76% / 91%.
//
// Jayden Hard.wav has 2 seconds cut out near the start (2.6–4.7 s): a C5 and an E4
// played before the music, which aren't on the sheet.

import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseScore } from '../review/scoreEdit'
import { readWav } from '../test/wavFile'
import { expectedMusic } from './expectedNotes'
import { findPlayedNotes } from './playedNotes'

const TAKES = '../tenor sax testing/'
const SHEETS = '../music sheet testing/homr results/'

/** How many notes of `a` and `b` line up in the same order (longest common subsequence). */
function inOrder(a: number[], b: number[]): number {
  const row = new Array<number>(b.length + 1).fill(0)
  for (const x of a) {
    let diagonal = 0
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]
      row[j] = x === b[j - 1] ? diagonal + 1 : Math.max(row[j], row[j - 1])
      diagonal = above
    }
  }
  return row[b.length]
}

function listen(name: string) {
  const take = readWav(new Uint8Array(readFileSync(`${TAKES}${name}.wav`)))
  const played = findPlayedNotes(take, { instrument: 'tenor' }).notes
  const sheet = expectedMusic(parseScore(readFileSync(`${SHEETS}${name}.musicxml`, 'utf8'))).notes
  const matched = inOrder(
    played.map((note) => note.pitch),
    sheet.map((note) => note.pitch),
  )
  return { played, sheet, matched }
}

const cases = [
  // name, least share of played notes on the sheet, least share of the sheet played
  // (Simple's recording only covers part of the piece)
  ['Jayden Simple', 0.95, 0.45],
  ['Jayden Normal', 0.9, 0.87],
  ['Jayden Hard', 0.83, 0.9],
] as const

describe.runIf(existsSync(TAKES) && existsSync(SHEETS))('real tenor sax takes', () => {
  it.each(cases)(
    '%s: the notes found follow the sheet',
    (name, playedShare, sheetShare) => {
      const { played, sheet, matched } = listen(name)
      expect(matched / played.length).toBeGreaterThanOrEqual(playedShare)
      expect(matched / sheet.length).toBeGreaterThanOrEqual(sheetShare)
      // Every note is one a tenor can play, written from low B♭ to altissimo
      for (const note of played) expect(note.pitch).toBeGreaterThanOrEqual(58)
      for (const note of played) expect(note.pitch).toBeLessThanOrEqual(96)
    },
    60_000,
  )

  it('Jayden Hard starts on the sheet’s first note, with the extra pickup cut out', () => {
    expect(listen('Jayden Hard').played[0].pitch).toBe(72) // C5
  }, 60_000)
})
