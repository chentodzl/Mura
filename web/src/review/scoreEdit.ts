// Small, safe edits to a scanned score (a MusicXML document), for the review screen.
// Every function changes the document it's given; the screen re-draws afterwards.

import { voiceTotals } from '../scan/scoreXml'

const STEPS = 'CDEFGAB'
// Order sharps are added to a key signature (flats are the reverse)
const SHARP_ORDER = 'FCGDAEB'
const ACCIDENTAL_ALTER: Record<string, number> = {
  sharp: 1,
  flat: -1,
  natural: 0,
  'double-sharp': 2,
  'sharp-sharp': 2,
  'flat-flat': -2,
}
// Where <accidental> goes in a <note>: before the first of these (MusicXML's order)
const AFTER_ACCIDENTAL = [
  'time-modification', 'stem', 'notehead', 'notehead-text', 'staff', 'beam',
  'notations', 'lyric', 'play', 'listen',
]

export type Accidental = 'sharp' | 'flat' | 'natural'

export function parseScore(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml')
}

export function serializeScore(doc: Document): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(doc.documentElement)
}

export function children(parent: Element, name: string): Element[] {
  return Array.from(parent.children).filter((child) => child.tagName === name)
}

function childText(parent: Element, name: string): string | null {
  return children(parent, name)[0]?.textContent?.trim() ?? null
}

function setChildText(parent: Element, name: string, value: string) {
  let element = children(parent, name)[0]
  if (!element) {
    element = parent.ownerDocument.createElement(name)
    parent.appendChild(element)
  }
  element.textContent = value
}

export function parts(doc: Document): Element[] {
  return children(doc.documentElement, 'part')
}

export function measures(part: Element): Element[] {
  return children(part, 'measure')
}

export function noteStaff(note: Element): string {
  return childText(note, 'staff') ?? '1'
}

/** Bar numbers go 1, 2, 3… in every part (homr starts each page from 1). */
export function renumber(doc: Document) {
  for (const part of parts(doc)) {
    measures(part).forEach((measure, index) => measure.setAttribute('number', String(index + 1)))
  }
}

/** The key signature (sharps > 0, flats < 0) in force at a bar, counting from bar 1. */
export function keyAt(part: Element, barIndex: number): number {
  let fifths = 0
  measures(part)
    .slice(0, barIndex + 1)
    .forEach((measure) => {
      for (const key of Array.from(measure.getElementsByTagName('fifths'))) {
        fifths = Number(key.textContent) || 0
      }
    })
  return fifths
}

/** How the key signature changes a note name: F in G major -> +1. */
export function keyAlter(step: string, fifths: number): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0
  if (fifths < 0) return [...SHARP_ORDER].reverse().slice(0, -fifths).includes(step) ? -1 : 0
  return 0
}

/** A note's line or space as one number (C4 = 28), so steps can be added. */
function diatonic(step: string, octave: number) {
  return octave * 7 + STEPS.indexOf(step)
}

/** The pitch on a clef's bottom staff line, as a diatonic number. */
export function clefBottomLine(sign: string, line: number): number {
  const reference = sign === 'F' ? diatonic('F', 3) : sign === 'C' ? diatonic('C', 4) : diatonic('G', 4)
  return reference - 2 * (line - 1)
}

/** The clef in force at a note (on its own staff), from this bar or an earlier one. */
function clefAt(note: Element): { sign: string; line: number; octaveChange: number } {
  const staff = childText(note, 'staff') ?? '1'
  for (let measure: Element | null = note.parentElement; measure; measure = measure.previousElementSibling) {
    if (measure.tagName !== 'measure') continue
    const clefs = Array.from(measure.getElementsByTagName('clef')).filter(
      (clef) =>
        (clef.getAttribute('number') ?? '1') === staff &&
        // In the note's own bar, only a clef before the note counts
        (measure !== note.parentElement || clef.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING),
    )
    const clef = clefs[clefs.length - 1]
    if (clef) {
      return {
        sign: childText(clef, 'sign') ?? 'G',
        line: Number(childText(clef, 'line') ?? 2),
        octaveChange: Number(childText(clef, 'clef-octave-change') ?? 0),
      }
    }
  }
  return { sign: 'G', line: 2, octaveChange: 0 }
}

/** Moves a note by whole steps (lines and spaces), keeping it on the right octave. */
function shiftPitch(pitch: Element, steps: number) {
  const step = childText(pitch, 'step') ?? 'C'
  const octave = Number(childText(pitch, 'octave') ?? 4)
  const moved = diatonic(step, octave) + steps
  setChildText(pitch, 'step', STEPS[((moved % 7) + 7) % 7])
  setChildText(pitch, 'octave', String(Math.floor(moved / 7)))
}

/** Sets <alter> from the note's printed accidental, or else from the key signature. */
function settleAlter(note: Element, fifths: number) {
  const pitch = children(note, 'pitch')[0]
  if (!pitch) return
  const printed = childText(note, 'accidental')
  const alter =
    printed && printed in ACCIDENTAL_ALTER
      ? ACCIDENTAL_ALTER[printed]
      : keyAlter(childText(pitch, 'step') ?? 'C', fifths)
  const existing = children(pitch, 'alter')[0]
  if (alter === 0) {
    existing?.remove()
    return
  }
  const element = existing ?? pitch.ownerDocument.createElement('alter')
  element.textContent = String(alter)
  if (!existing) pitch.insertBefore(element, children(pitch, 'octave')[0] ?? null)
}

export type ClefFix = {
  part: number
  staff: string
  bars: number[] // bar numbers, from 1
  found: { sign: string; line: number }
  usual: { sign: string; line: number }
}

/**
 * Puts the usual clef back on bars read in the wrong one (a shadow over a treble clef
 * read as bass clef, for example). The notes keep their place on the staff, so their
 * names change with the clef: what homr called G2 in bass clef is E4 in treble clef.
 */
export function changeClef(doc: Document, fix: ClefFix) {
  const part = parts(doc)[fix.part]
  if (!part) return
  const shift = clefBottomLine(fix.usual.sign, fix.usual.line) - clefBottomLine(fix.found.sign, fix.found.line)
  const bars = measures(part)
  for (const bar of fix.bars) {
    const measure = bars[bar - 1]
    if (!measure) continue
    for (const clef of Array.from(measure.getElementsByTagName('clef'))) {
      if ((clef.getAttribute('number') ?? '1') !== fix.staff) continue
      setChildText(clef, 'sign', fix.usual.sign)
      setChildText(clef, 'line', String(fix.usual.line))
    }
    const fifths = keyAt(part, bar - 1)
    for (const note of children(measure, 'note')) {
      const pitch = children(note, 'pitch')[0]
      if (!pitch || noteStaff(note) !== fix.staff) continue
      shiftPitch(pitch, shift)
      settleAlter(note, fifths)
    }
  }
  // The bar after used to switch back to the usual clef; that switch isn't needed now
  const after = bars[fix.bars[fix.bars.length - 1]]
  for (const clef of Array.from(after?.getElementsByTagName('clef') ?? [])) {
    const sameStaff = (clef.getAttribute('number') ?? '1') === fix.staff
    const same = childText(clef, 'sign') === fix.usual.sign && Number(childText(clef, 'line')) === fix.usual.line
    if (!sameStaff || !same) continue
    const attributes = clef.parentElement
    clef.remove()
    if (attributes?.tagName === 'attributes' && attributes.children.length === 0) attributes.remove()
  }
}

/**
 * Changes how many bars a multi-bar rest lasts. MusicXML writes it as the first bar
 * (with the number) followed by the other bars of rest, so bars are added or removed
 * after it, and every bar is numbered again. Returns how many bars were added (or
 * removed, if negative), so later bar numbers can be moved along.
 */
export function setRestCount(doc: Document, bar: number, count: number): number {
  let change = 0
  for (const part of parts(doc)) {
    const bars = measures(part)
    const first = bars[bar - 1]
    const number = first?.getElementsByTagName('multiple-rest')[0]
    if (!first || !number) continue
    const old = Number(number.textContent) || 1
    number.textContent = String(count)
    change = count - old
    // The bars the rest covered after its first bar
    const covered = bars.slice(bar, bar - 1 + old)
    if (change > 0) {
      const template = covered[covered.length - 1] ?? first
      let after: Element = covered[covered.length - 1] ?? first
      for (let i = 0; i < change; i += 1) {
        const copy = template.cloneNode(true) as Element
        // The copy is a plain bar of rest: no rest number, no line or page break
        for (const tag of ['measure-style', 'print']) {
          for (const element of Array.from(copy.getElementsByTagName(tag))) element.remove()
        }
        after.after(copy)
        after = copy
      }
    } else if (change < 0) {
      covered.slice(covered.length + change).forEach((measure) => measure.remove())
    }
  }
  renumber(doc)
  return change
}

export type NoteRef = { part: number; bar: number; index: number } // bar from 1; index among the bar's <note>s

export function findNote(doc: Document, ref: NoteRef): Element | null {
  const part = parts(doc)[ref.part]
  const measure = part ? measures(part)[ref.bar - 1] : undefined
  return measure ? (children(measure, 'note')[ref.index] ?? null) : null
}

/** Moves a note up (+1) or down (-1) a line or space. It takes the key signature's sharp or flat. */
export function moveNote(doc: Document, ref: NoteRef, steps: number) {
  const note = findNote(doc, ref)
  const pitch = note && children(note, 'pitch')[0]
  if (!note || !pitch) return
  shiftPitch(pitch, steps)
  children(note, 'accidental').forEach((element) => element.remove())
  settleAlter(note, keyAt(parts(doc)[ref.part], ref.bar - 1))
}

/** Gives a note a printed sharp, flat or natural. */
export function setAccidental(doc: Document, ref: NoteRef, accidental: Accidental) {
  const note = findNote(doc, ref)
  if (!note || !children(note, 'pitch')[0]) return
  let element = children(note, 'accidental')[0]
  if (!element) {
    element = doc.createElement('accidental')
    const before = Array.from(note.children).find((child) => AFTER_ACCIDENTAL.includes(child.tagName))
    note.insertBefore(element, before ?? null)
  }
  element.textContent = accidental
  settleAlter(note, 0)
}

/** "B♭4", "F♯5", "C4" */
export function noteName(doc: Document, ref: NoteRef): string {
  const pitch = findNote(doc, ref)?.getElementsByTagName('pitch')[0]
  if (!pitch) return ''
  const alter = Number(childText(pitch, 'alter') ?? 0)
  const sign = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' }[alter] ?? ''
  return `${childText(pitch, 'step')}${sign}${childText(pitch, 'octave')}`
}

// Note lengths the review screen offers, shortest first (MusicXML's <type> names)
export const LENGTHS = ['32nd', '16th', 'eighth', 'quarter', 'half', 'whole'] as const
export type Length = (typeof LENGTHS)[number]
const QUARTERS: Record<Length, number> = { '32nd': 1 / 8, '16th': 1 / 4, eighth: 1 / 2, quarter: 1, half: 2, whole: 4 }
const BEAM_COUNT: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4, '128th': 5 }
// Where <dot> and <beam> go in a <note> (MusicXML's order)
const AFTER_DOT = ['accidental', ...AFTER_ACCIDENTAL]
const AFTER_BEAM = ['notations', 'lyric', 'play', 'listen']

function insertBefore(note: Element, element: Element, laterTags: string[]) {
  const before = Array.from(note.children).find((child) => laterTags.includes(child.tagName))
  note.insertBefore(element, before ?? null)
}

const isChordNote = (note: Element) => children(note, 'chord').length > 0
const isGrace = (note: Element) => children(note, 'grace').length > 0
const voiceOf = (note: Element) => `${noteStaff(note)}/${childText(note, 'voice') ?? '1'}`

/** The bar's time signature and divisions (steps per quarter note), counting from bar 1. */
export function timeAt(part: Element, barIndex: number) {
  let divisions = 1
  let beats = 4
  let beatType = 4
  for (const measure of measures(part).slice(0, barIndex + 1)) {
    for (const attributes of children(measure, 'attributes')) {
      const newDivisions = Number(childText(attributes, 'divisions'))
      if (newDivisions > 0) divisions = newDivisions
      const time = children(attributes, 'time')[0]
      if (time && Number(childText(time, 'beats')) > 0) {
        beats = Number(childText(time, 'beats'))
        beatType = Number(childText(time, 'beat-type')) || 4
      }
    }
  }
  return { divisions, beats, beatType }
}

/** Whether the tapped <note> is a rest. */
export function isRest(doc: Document, ref: NoteRef): boolean {
  const note = findNote(doc, ref)
  return note ? children(note, 'rest').length > 0 : false
}

const isBarRest = (note: Element) => children(note, 'rest')[0]?.getAttribute('measure') === 'yes'

/**
 * How long a note or rest is drawn: its length (if one Mura offers) and whether
 * it's dotted. A rest for the whole bar counts as a whole rest, whatever the time.
 */
export function noteLength(doc: Document, ref: NoteRef): { length: Length | null; dotted: boolean } {
  const note = findNote(doc, ref)
  if (note && isBarRest(note)) return { length: 'whole', dotted: false }
  const type = note ? childText(note, 'type') : null
  return {
    length: LENGTHS.find((length) => length === type) ?? null,
    dotted: note ? children(note, 'dot').length === 1 : false,
  }
}

/**
 * How many beats the note's voice fills in its bar, against how many the time signature
 * asks for (in the time signature's beats: quarters in 4/4, eighths in 6/8).
 */
export function voiceBeats(doc: Document, ref: NoteRef): { beats: number; expected: number } {
  const part = parts(doc)[ref.part]
  const note = findNote(doc, ref)
  if (!part || !note) return { beats: 0, expected: 0 }
  const { divisions, beats, beatType } = timeAt(part, ref.bar - 1)
  const total = voiceTotals(note.parentElement!).get(voiceOf(note)) ?? 0
  return { beats: (total / divisions) * (beatType / 4), expected: beats }
}

/**
 * How many beats a bar fills, against how many it should. With several voices (or
 * parts), the first one that doesn't add up is the one counted, so the count shows
 * what's wrong; when they all add up, it shows the full bar.
 */
export function barBeats(doc: Document, bar: number): { beats: number; expected: number } {
  let result: { beats: number; expected: number } | null = null
  for (const part of parts(doc)) {
    const measure = measures(part)[bar - 1]
    if (!measure) continue
    const { divisions, beats, beatType } = timeAt(part, bar - 1)
    for (const total of voiceTotals(measure).values()) {
      if (total === 0) continue
      const counted = { beats: (total / divisions) * (beatType / 4), expected: beats }
      if (Math.abs(counted.beats - counted.expected) > 1e-9) return counted
      result ??= counted
    }
  }
  return result ?? { beats: 0, expected: 0 }
}

/** Multiplies every duration in a part, so shorter notes can be written in whole steps. */
function scaleDivisions(part: Element, factor: number) {
  for (const tag of ['divisions', 'duration']) {
    for (const element of Array.from(part.getElementsByTagName(tag))) {
      element.textContent = String(Number(element.textContent) * factor)
    }
  }
}

/**
 * Changes a note's length (and the other notes of its chord), as when homr read a 16th
 * as a 32nd. Triplets stay triplets. The bar's later voices keep their place, and the
 * note's beam group is beamed again for the new length.
 *
 * Rests change the same way, except that a whole rest means "rest for the whole bar",
 * as in printed music: it fills the bar in any time signature and can't be dotted.
 */
export function setLength(doc: Document, ref: NoteRef, length: Length, dotted: boolean) {
  const part = parts(doc)[ref.part]
  let head = findNote(doc, ref)
  if (!part || !head || isGrace(head)) return
  const rest = children(head, 'rest')[0]
  if (!rest && !children(head, 'pitch')[0]) return
  const barRest = Boolean(rest) && length === 'whole'
  // A chord's first note carries its time; the others follow it
  while (isChordNote(head) && head.previousElementSibling?.tagName === 'note') head = head.previousElementSibling
  const chord = [head]
  for (let next = head.nextElementSibling; next?.tagName === 'note' && isChordNote(next); next = next.nextElementSibling) {
    chord.push(next)
  }

  // The new duration, in the bar's divisions
  const tuplet = children(head, 'time-modification')[0]
  const ratio = tuplet ? Number(childText(tuplet, 'normal-notes')) / Number(childText(tuplet, 'actual-notes')) || 1 : 1
  const time = timeAt(part, ref.bar - 1)
  const quarters = barRest ? (time.beats * 4) / time.beatType : QUARTERS[length] * (dotted ? 1.5 : 1) * ratio
  let { divisions } = time
  const steps = quarters * divisions
  if (Math.abs(steps - Math.round(steps)) > 1e-9) {
    const factor = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 96].find((f) => Math.abs(steps * f - Math.round(steps * f)) < 1e-9)
    if (!factor) return
    scaleDivisions(part, factor)
    divisions *= factor
  }
  const duration = Math.round(quarters * divisions)
  const change = duration - Number(childText(head, 'duration') ?? 0)

  for (const note of chord) {
    setChildText(note, 'duration', String(duration))
    children(note, 'dot').forEach((dot) => dot.remove())
    if (rest) {
      // A rest for the whole bar is written without a length, like notation apps do
      if (barRest) {
        rest.setAttribute('measure', 'yes')
        children(note, 'type').forEach((type) => type.remove())
        continue
      }
      rest.removeAttribute('measure')
    }
    let type = children(note, 'type')[0]
    if (!type) {
      type = doc.createElement('type')
      insertBefore(note, type, ['dot', ...AFTER_DOT])
    }
    type.textContent = length
    if (dotted) insertBefore(note, doc.createElement('dot'), AFTER_DOT)
  }

  // The next <backup> goes back to the start of the bar for the next voice: it moves too
  for (let next = chord[chord.length - 1].nextElementSibling; next; next = next.nextElementSibling) {
    if (next.tagName !== 'backup') continue
    setChildText(next, 'duration', String(Math.max(0, Number(childText(next, 'duration') ?? 0) + change)))
    break
  }

  rebeam(head)
}

const beamsOf = (note: Element) => children(note, 'beam')
const firstBeam = (note: Element) =>
  beamsOf(note).find((beam) => (beam.getAttribute('number') ?? '1') === '1')?.textContent?.trim()

/**
 * Beams the note's group again after its length changed: a 16th has two beams, a
 * 32nd three. A note that's now a quarter or longer can't be beamed, so the group
 * splits around it, and a note left on its own gets a flag instead.
 */
function rebeam(head: Element) {
  const voice = voiceOf(head)
  const notes = children(head.parentElement!, 'note').filter(
    (note) => !isChordNote(note) && !isGrace(note) && voiceOf(note) === voice,
  )
  // The beam groups as homr wrote them
  let group: Element[] = []
  let found: Element[] | null = null
  for (const note of notes) {
    const beam = firstBeam(note)
    if (beam === 'begin') group = [note]
    else if (beam === 'continue' || beam === 'end') group.push(note)
    else group = [note]
    if (group.includes(head) && (!beam || beam === 'end')) {
      found = group
      break
    }
  }
  if (!found) return

  // The chord notes that carry beams of their own move with their first note
  const members = new Map<Element, Element[]>()
  for (const note of found) {
    const all = [note]
    for (let next = note.nextElementSibling; next?.tagName === 'note' && isChordNote(next); next = next.nextElementSibling) {
      if (beamsOf(next).length) all.push(next)
    }
    members.set(note, all)
    for (const member of all) beamsOf(member).forEach((beam) => beam.remove())
  }

  // Runs of notes short enough to beam
  const count = (note: Element) => (children(note, 'rest').length ? 0 : (BEAM_COUNT[childText(note, 'type') ?? ''] ?? 0))
  const runs: Element[][] = [[]]
  for (const note of found) {
    if (count(note) > 0) runs[runs.length - 1].push(note)
    else runs.push([])
  }
  for (const run of runs) {
    if (run.length < 2) continue
    const levels = run.map(count)
    for (let level = 1; level <= Math.max(...levels); level += 1) {
      run.forEach((note, i) => {
        if (levels[i] < level) return
        const before = i > 0 && levels[i - 1] >= level
        const after = i < run.length - 1 && levels[i + 1] >= level
        const value = before && after ? 'continue' : after ? 'begin' : before ? 'end' : i === 0 ? 'forward hook' : 'backward hook'
        for (const member of members.get(note)!) {
          const beam = member.ownerDocument.createElement('beam')
          beam.setAttribute('number', String(level))
          beam.textContent = value
          insertBefore(member, beam, AFTER_BEAM)
        }
      })
    }
  }
}

// ── Adding, removing and swapping notes ──────────────────────────────────────
// Kept small on purpose: a copy of a note goes right after it, a note or rest can be
// taken out, and a note can become a rest (or back). Chords and second voices are
// left as they are.

const duration = (note: Element) => Number(childText(note, 'duration') ?? 0)
const isMainNote = (note: Element) => !isChordNote(note) && !isGrace(note)

/** A chord's first note and the notes stacked on it (or just the note). */
function chordOf(note: Element): Element[] {
  let head = note
  while (isChordNote(head) && head.previousElementSibling?.tagName === 'note') head = head.previousElementSibling
  const chord = [head]
  for (let next = head.nextElementSibling; next?.tagName === 'note' && isChordNote(next); next = next.nextElementSibling) {
    chord.push(next)
  }
  return chord
}

/** The notes beamed together with this one (its first beam), or just the note. */
function beamGroupOf(note: Element): Element[] {
  const voice = voiceOf(note)
  const notes = children(note.parentElement!, 'note').filter((n) => isMainNote(n) && voiceOf(n) === voice)
  let group: Element[] = []
  for (const n of notes) {
    const beam = firstBeam(n)
    if (beam === 'begin') group = [n]
    else if ((beam === 'continue' || beam === 'end') && group.length) group.push(n)
    else group = [n]
    if (group.includes(note) && (!beam || beam === 'end')) return group
  }
  return [note]
}

/** Beams a set of notes together again (or leaves a single note with a flag). */
function regroup(members: Element[]) {
  for (const note of members) beamsOf(note).forEach((beam) => beam.remove())
  if (members.length < 2) return
  members.forEach((note, i) => {
    const beam = note.ownerDocument.createElement('beam')
    beam.setAttribute('number', '1')
    beam.textContent = i === 0 ? 'begin' : i === members.length - 1 ? 'end' : 'continue'
    insertBefore(note, beam, AFTER_BEAM)
  })
  rebeam(members[0])
}

/** The next voice starts after a <backup> that goes back the length of this one. */
function moveNextBackup(after: Element, change: number) {
  for (let next = after.nextElementSibling; next; next = next.nextElementSibling) {
    if (next.tagName !== 'backup') continue
    setChildText(next, 'duration', String(Math.max(0, duration(next) + change)))
    return
  }
}

const refOf = (ref: NoteRef, note: Element): NoteRef => ({
  ...ref,
  index: children(note.parentElement!, 'note').indexOf(note),
})

/**
 * Puts a copy of the note (or rest) right after it, in the same beam group, and
 * returns where the copy is. The copy has no ties, slurs or tuplet brackets of its own.
 */
export function addNoteAfter(doc: Document, ref: NoteRef): NoteRef | null {
  const note = findNote(doc, ref)
  if (!note || isGrace(note)) return null
  const chord = chordOf(note)
  const head = chord[0]
  const copy = head.cloneNode(true) as Element
  for (const tag of ['tie', 'lyric']) children(copy, tag).forEach((element) => element.remove())
  for (const notations of children(copy, 'notations')) {
    for (const tag of ['tied', 'slur', 'tuplet']) children(notations, tag).forEach((element) => element.remove())
    if (notations.children.length === 0) notations.remove()
  }
  // A copy of a rest for the whole bar is a plain whole rest, to be shortened
  const rest = children(copy, 'rest')[0]
  if (rest?.getAttribute('measure') === 'yes') {
    rest.removeAttribute('measure')
    if (!children(copy, 'type')[0]) {
      const type = doc.createElement('type')
      type.textContent = 'whole'
      insertBefore(copy, type, ['dot', ...AFTER_DOT])
    }
  }
  beamsOf(copy).forEach((beam) => beam.remove())

  const group = beamGroupOf(head)
  chord[chord.length - 1].after(copy)
  moveNextBackup(copy, duration(copy))
  if (group.length > 1) regroup([...group.slice(0, group.indexOf(head) + 1), copy, ...group.slice(group.indexOf(head) + 1)])
  return refOf(ref, copy)
}

/** Whether the note can be taken out: a bar keeps at least one note or rest. */
export function canRemoveNote(doc: Document, ref: NoteRef): boolean {
  const note = findNote(doc, ref)
  if (!note || isGrace(note)) return false
  if (chordOf(note).length > 1) return true // one note of a chord
  return children(note.parentElement!, 'note').filter(isMainNote).length > 1
}

/**
 * Takes a note or rest out of its bar. Returns the note to show next (the one before
 * it, or the first in the bar), or null if it can't be removed.
 */
export function removeNote(doc: Document, ref: NoteRef): NoteRef | null {
  if (!canRemoveNote(doc, ref)) return null
  const note = findNote(doc, ref)!
  const chord = chordOf(note)
  if (chord.length > 1) {
    // One note of a chord: the next one up takes over as its first note, beams and all
    if (note === chord[0]) {
      const next = chord[1]
      children(next, 'chord').forEach((element) => element.remove())
      if (!beamsOf(next).length) for (const beam of beamsOf(note)) insertBefore(next, beam.cloneNode(true) as Element, AFTER_BEAM)
      note.remove()
      return refOf(ref, next)
    }
    note.remove()
    return refOf(ref, chord[0])
  }
  const group = beamGroupOf(note)
  const mains = children(note.parentElement!, 'note').filter(isMainNote)
  const before = mains[mains.indexOf(note) - 1]
  const measure = note.parentElement!
  moveNextBackup(note, -duration(note))
  note.remove()
  if (group.length > 1) regroup(group.filter((n) => n !== note))
  return refOf(ref, before ?? children(measure, 'note').filter(isMainNote)[0])
}

/** Whether the note can be swapped for a rest (or back): not part of a chord. */
export function canSwapRest(doc: Document, ref: NoteRef): boolean {
  const note = findNote(doc, ref)
  return Boolean(note) && !isGrace(note!) && chordOf(note!).length === 1
}

/**
 * Swaps a note for a rest of the same length, or a rest for a note. A new note takes
 * the pitch of the note before it in the bar (or after it, or else B4), ready to move.
 */
export function swapRest(doc: Document, ref: NoteRef) {
  if (!canSwapRest(doc, ref)) return
  const note = findNote(doc, ref)!
  const pitch = children(note, 'pitch')[0]
  if (pitch) {
    const group = beamGroupOf(note)
    pitch.replaceWith(doc.createElement('rest'))
    for (const tag of ['accidental', 'tie', 'stem', 'notehead']) children(note, tag).forEach((element) => element.remove())
    for (const notations of children(note, 'notations')) {
      children(notations, 'tied').forEach((element) => element.remove())
      if (notations.children.length === 0) notations.remove()
    }
    beamsOf(note).forEach((beam) => beam.remove())
    if (group.length > 1) regroup(group.filter((n) => n !== note))
    // A rest under a beam would be drawn level with the notes beside it (low down for
    // low notes), so it's pinned to the staff's middle line, where rests usually sit
    const at = group.indexOf(note)
    if (at > 0 && at < group.length - 1) {
      const clef = clefAt(note)
      const middle = clefBottomLine(clef.sign, clef.line) + 4 + 7 * clef.octaveChange
      const rest = children(note, 'rest')[0]
      for (const [tag, value] of [['display-step', STEPS[middle % 7]], ['display-octave', String(Math.floor(middle / 7))]]) {
        const element = doc.createElement(tag)
        element.textContent = value
        rest.appendChild(element)
      }
    }
    return
  }
  const rest = children(note, 'rest')[0]
  if (!rest) return
  const voice = voiceOf(note)
  const all = children(note.parentElement!, 'note').filter((n) => voiceOf(n) === voice)
  const at = all.indexOf(note)
  const near = [...all.slice(0, at).reverse(), ...all.slice(at + 1)].find((n) => children(n, 'pitch')[0])
  const newPitch = near
    ? (children(near, 'pitch')[0].cloneNode(true) as Element)
    : parseScore('<pitch><step>B</step><octave>4</octave></pitch>').documentElement
  if (rest.getAttribute('measure') === 'yes' && !children(note, 'type')[0]) {
    const type = doc.createElement('type')
    type.textContent = 'whole'
    insertBefore(note, type, ['dot', ...AFTER_DOT])
  }
  rest.replaceWith(doc.importNode(newPitch, true))
}
