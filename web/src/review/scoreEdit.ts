// Small, safe edits to a scanned score (a MusicXML document), for the review screen.
// Every function changes the document it's given; the screen re-draws afterwards.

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
