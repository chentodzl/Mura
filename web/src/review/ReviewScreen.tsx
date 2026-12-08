// "Check your music": after scanning, step through the bars Mura is unsure about,
// fix what's easy to fix (a clef, a rest count, a note's pitch or length), and choose
// how strictly each bar is checked. A switch shows the player's own page to compare.
//
// The same screen edits the sheet again from the practice page (mode "edit"): no
// stepping through, just tap a note or a bar to change it, then Done to practise.

import { useEffect, useMemo, useRef, useState } from 'react'
import { checkScore } from '../scan/scoreXml'
import { LEVEL_NAMES, LEVELS, PIECE_LEVELS, levelOf, shiftBars, type Level } from './barChecks'
import { NoteLengthIcon, RestLengthIcon } from './NoteLengthIcon'
import { fixText, setFixUndone, type AutoFix } from './autoFix'
import { barMatches, resetBar } from './barReset'
import { OriginalPages } from './OriginalPages'
import { noteKey } from './osmdLayout'
import { pageBoxes } from './pageBoxes'
import { LENGTH_NAMES, REST_NAMES, barsLabel, beatsLabel, clefName, inScope, shiftItems, type ReviewItem } from './reviewItems'
import { finishReview, type ReviewState } from './reviewState'
import { ReviewSheet, type BarMark } from './ReviewSheet'
import type { Anchor, TopBarReader } from './viewAnchor'
import { ViewDrawer } from '../sheet/ViewDrawer'
import {
  addNoteAfter,
  barBeats,
  canRemoveNote,
  canSwapRest,
  changeClef,
  isRest,
  LENGTHS,
  moveNote,
  noteLength,
  noteName,
  parseScore,
  removeNote,
  serializeScore,
  setAccidental,
  setLength,
  setRestCount,
  swapRest,
  voiceBeats,
  type Accidental,
  type Length,
  type NoteRef,
} from './scoreEdit'

type Selection =
  | { kind: 'item'; id: string }
  | { kind: 'bar'; bar: number }
  | { kind: 'summary' }
  | { kind: 'discard' } // editing: asking before throwing the changes away

type Props = {
  initial: ReviewState
  pages: { url: string }[]
  name: string // the sheet's name, without .musicxml
  mode?: 'check' | 'edit' // checking after a scan, or editing again from the practice page
  onChange?: (state: ReviewState) => void // after each fix, so it can be saved
  onBack?: (state: ReviewState) => void // checking only
  onDone: (file: File, state: ReviewState) => void // the sheet to practise, and its checking
  onCancel?: () => void // editing only: the changes are thrown away
}

// "a", "a and b", "a, b and c"
function listed(parts: string[]) {
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

export function ReviewScreen({ initial, pages, name, mode = 'check', onChange, onBack, onDone, onCancel }: Props) {
  const editing = mode === 'edit'
  const [state, setState] = useState(initial)
  useEffect(() => {
    onChange?.(state)
  }, [state, onChange])
  const [view, setView] = useState<'scanned' | 'original'>('scanned')
  // Switching views keeps the bar at the top of the screen, not the selected bar
  const topBarRef: TopBarReader = useRef(null)
  const [landOn, setLandOn] = useState<Anchor | null>(null)
  const [note, setNote] = useState<NoteRef | null>(null)
  const [restDraft, setRestDraft] = useState<number | null>(null)
  // Editing starts with nothing picked: the player taps what they want to change
  const firstOpen = editing
    ? undefined
    : initial.items.find((item) => !initial.done.includes(item.id) && inScope(item, initial.scope))
  const [selection, setSelection] = useState<Selection>(
    firstOpen ? { kind: 'item', id: firstOpen.id } : { kind: 'summary' },
  )
  const finish = () => onDone(finishReview(state, name), state)
  // Cancel asks first once something has changed, so a stray tap can't lose the edits
  const cancel = () => (state === initial ? onCancel?.() : select({ kind: 'discard' }))

  const { xml, items, done, checks, scope } = state
  const doc = useMemo(() => parseScore(xml), [xml])
  const startDoc = useMemo(() => (state.start ? parseScore(state.start.xml) : null), [state.start])
  const boxes = useMemo(() => pageBoxes(doc), [doc])
  // The arrows step through the group the player chose; any open item can still be tapped
  const scoped = items.filter((item) => inScope(item, scope))
  const open = scoped.filter((item) => !done.includes(item.id))
  const current = selection.kind === 'item' ? items.find((item) => item.id === selection.id) : undefined

  // Highlights: bars still to check, and a tick on checked ones
  const marks = useMemo(() => {
    const result = new Map<number, BarMark>()
    const undone = new Set((state.autoFixed ?? []).filter((fix) => fix.undone).map((fix) => fix.bar))
    for (const item of items) {
      const isDone = done.includes(item.id)
      if (item.kind === 'fixed' && !undone.has(item.bars[0])) result.set(item.bars[0], 'fixed')
      else if (isDone) result.set(item.bars[0], 'done')
      else for (const bar of item.bars) result.set(bar, 'unsure')
    }
    return result
  }, [items, done, state.autoFixed])

  // Labels above bars checked differently from the rest of the piece
  const labels = useMemo(() => {
    const result = new Map<number, string>()
    for (const [bar, level] of checks.bars) if (level !== checks.piece) result.set(bar, LEVEL_NAMES[level])
    return result
  }, [checks])

  const selectedBars =
    selection.kind === 'bar' ? [selection.bar] : current ? current.bars : note ? [note.bar] : []

  function edit(change: (doc: Document) => void) {
    const copy = parseScore(xml)
    change(copy)
    setState((s) => ({ ...s, xml: serializeScore(copy) }))
  }

  function select(next: Selection) {
    setSelection(next)
    setNote(null)
    setRestDraft(null)
  }

  // After an item is checked, go on to the next one still open further on in the
  // music, then back to any skipped earlier, then the summary
  function check(id: string, update: Partial<ReviewState> = {}) {
    const after = { ...state, ...update, done: state.done.includes(id) ? state.done : [...state.done, id] }
    setState(after)
    const from = after.items.find((item) => item.id === id)?.bars[0] ?? 0
    const stillOpen = after.items.filter((item) => !after.done.includes(item.id) && inScope(item, after.scope))
    const next = editing ? undefined : (stillOpen.find((item) => item.bars[0] > from) ?? stillOpen[0])
    select(next ? { kind: 'item', id: next.id } : { kind: 'summary' })
  }

  function step(direction: number) {
    if (open.length === 0) return
    const index = current ? open.findIndex((item) => item.id === current.id) : -1
    const next = open[(index + direction + open.length) % open.length]
    select({ kind: 'item', id: next.id })
  }

  function tapBar(bar: number) {
    const item = items.find((it) => !done.includes(it.id) && it.bars.includes(bar))
    select(item ? { kind: 'item', id: item.id } : { kind: 'bar', bar })
  }

  function setLevel(bar: number, level: Level) {
    setState((s) => {
      const bars = new Map(s.checks.bars)
      bars.set(bar, level)
      return { ...s, checks: { ...s.checks, bars }, murasChoice: s.murasChoice.filter((b) => b !== bar) }
    })
  }

  // Whether a bar's notes add up, the way the list of bars to check sees it
  const addsUpIn = (music: string, bar: number) =>
    !checkScore(music).unsure.some((u) => u.bar === bar && u.reasons.includes('rhythm'))

  // A bar whose notes didn't add up counts as checked as soon as they do, without
  // waiting for "Next bar". An edit that breaks it again opens it again, but a bar
  // the player moved on from as it was stays checked.
  function rhythmDone(s: ReviewState, bar: number, addedUp: boolean, addsUp: boolean): string[] {
    const id = `rhythm-${bar}`
    if (!s.items.some((item) => item.id === id)) return s.done
    if (addsUp) return s.done.includes(id) ? s.done : [...s.done, id]
    return addedUp ? s.done.filter((d) => d !== id) : s.done
  }

  // A bar whose level Mura still chooses is checked fully once its notes add up,
  // and for pitch only while they don't
  // A change to a bar's rhythm (a length, an added or removed note). A note added or
  // removed moves the notes after it along, so Mura's own fix in that bar, which
  // remembers its notes by position, moves along with them.
  function editRhythm(bar: number, change: (doc: Document) => { part: number; at: number; by: 1 | -1 } | void) {
    const copy = parseScore(xml)
    const shift = change(copy)
    const changed = serializeScore(copy)
    const addedUp = addsUpIn(xml, bar)
    const addsUp = addsUpIn(changed, bar)
    setState((s) => {
      const autoFixed = !shift
        ? s.autoFixed
        : s.autoFixed?.map((fix) =>
            fix.bar !== bar
              ? fix
              : {
                  ...fix,
                  notes: fix.notes.flatMap((n) =>
                    n.part !== shift.part || n.index < shift.at
                      ? [n]
                      : shift.by < 0 && n.index === shift.at
                        ? []
                        : [{ ...n, index: n.index + shift.by }],
                  ),
                },
          )
      const done = rhythmDone(s, bar, addedUp, addsUp)
      if (!s.murasChoice.includes(bar)) return { ...s, xml: changed, autoFixed, done }
      const bars = new Map(s.checks.bars)
      if (addsUp) bars.delete(bar)
      else bars.set(bar, 'pitch-only')
      return { ...s, xml: changed, autoFixed, done, checks: { ...s.checks, bars } }
    })
  }

  function changeLength(ref: NoteRef, length: Length, dotted: boolean) {
    editRhythm(ref.bar, (d) => setLength(d, ref, length, dotted))
  }

  // The copy is selected straight away, ready for its pitch and length
  function addAfter(ref: NoteRef) {
    let added: NoteRef | null = null
    editRhythm(ref.bar, (d) => {
      added = addNoteAfter(d, ref)
      return added ? { part: ref.part, at: added.index, by: 1 } : undefined
    })
    if (added) setNote(added)
  }

  function remove(ref: NoteRef) {
    let next: NoteRef | null = null
    editRhythm(ref.bar, (d) => {
      next = removeNote(d, ref)
      return next ? { part: ref.part, at: ref.index, by: -1 } : undefined
    })
    setNote(next)
  }

  function applyRestCount(item: Extract<ReviewItem, { kind: 'multi-rest' }>, count: number) {
    if (count === item.count) {
      check(item.id)
      return
    }
    const copy = parseScore(xml)
    const change = setRestCount(copy, item.bars[0], count)
    // The starting copy gets the same rest count, so its bars line up for "Reset bar"
    const start = state.start && parseScore(state.start.xml)
    if (start) setRestCount(start, item.bars[0], count)
    const shiftFix = (fix: AutoFix) => (fix.bar > item.bars[0] ? { ...fix, bar: fix.bar + change } : fix)
    const updated = shiftItems(items, item.bars[0], change).map((it) =>
      it.id === item.id ? { ...it, count } : it,
    )
    check(item.id, {
      xml: serializeScore(copy),
      items: updated,
      checks: { ...checks, bars: shiftBars(checks.bars, item.bars[0], change) },
      murasChoice: state.murasChoice.map((bar) => (bar > item.bars[0] ? bar + change : bar)),
      autoFixed: state.autoFixed?.map(shiftFix),
      start: start && state.start ? { xml: serializeScore(start), autoFixed: state.start.autoFixed.map(shiftFix) } : state.start,
    })
  }

  // "Reset bar": back to how Mura read it when checking started, Mura's own fix
  // included. Its level goes back to Mura's choice too, unless the player chose one.
  function reset(bar: number) {
    if (!state.start || !startDoc) return
    const copy = parseScore(xml)
    resetBar(copy, startDoc, bar)
    const changed = serializeScore(copy)
    const startFix = state.start.autoFixed.find((fix) => fix.bar === bar)
    const addedUp = addsUpIn(xml, bar)
    const addsUp = addsUpIn(changed, bar)
    setState((s) => {
      const bars = new Map(s.checks.bars)
      let murasChoice = s.murasChoice
      if (startFix) {
        bars.delete(bar)
        murasChoice = murasChoice.filter((b) => b !== bar)
      } else if (murasChoice.includes(bar)) {
        if (addsUp) bars.delete(bar)
        else bars.set(bar, 'pitch-only')
      }
      return {
        ...s,
        xml: changed,
        done: rhythmDone(s, bar, addedUp, addsUp),
        checks: { ...s.checks, bars },
        murasChoice,
        autoFixed: s.autoFixed?.map((fix) => (fix.bar === bar && startFix ? { ...startFix, undone: false } : fix)),
      }
    })
    setNote(null)
  }

  // Shown only once the player has changed the bar
  const resetButton = (bar: number) =>
    startDoc && !barMatches(doc, startDoc, bar) ? (
      <button type="button" className="button-link" title="Put this bar back to how Mura read it" onClick={() => reset(bar)}>
        Reset bar
      </button>
    ) : null

  // Undo puts the bar back to how it was first read, checked for pitch only like any
  // bar that doesn't add up; "Use Mura's fix" makes the fix again
  function setUndone(fix: AutoFix, undone: boolean) {
    const copy = parseScore(xml)
    setFixUndone(copy, fix, undone)
    const changed = serializeScore(copy)
    setState((s) => {
      const bars = new Map(s.checks.bars)
      if (undone) bars.set(fix.bar, 'pitch-only')
      else bars.delete(fix.bar)
      return {
        ...s,
        xml: changed,
        checks: { ...s.checks, bars },
        murasChoice: undone ? [...s.murasChoice.filter((b) => b !== fix.bar), fix.bar] : s.murasChoice.filter((b) => b !== fix.bar),
        autoFixed: s.autoFixed?.map((f) => (f.bar === fix.bar ? { ...f, undone } : f)),
      }
    })
  }

  // How far off a bar is, and what Mura will listen for there, for the bar panels
  function barStatus(bar: number) {
    const { beats, expected } = barBeats(doc, bar)
    const off = beats - expected
    const addsUp = Math.abs(off) < 1e-9
    const level = levelOf(checks, bar)
    const text =
      level === 'skip'
        ? 'Mura skips this bar.'
        : addsUp && level === 'everything'
          ? 'This bar adds up now, so Mura checks it fully.'
          : level === 'pitch-only'
            ? 'Until it adds up, Mura only listens for the pitch in this bar.'
            : `Mura checks this bar for ${LEVEL_NAMES[level].toLowerCase()}.`
    const count = (
      <p className={`review-beats${addsUp ? ' is-right' : ' is-off'}`} aria-live="polite">
        {addsUp ? '✓ ' : ''}
        {beatsLabel(beats)} of {beatsLabel(expected)} beats
        {!addsUp && ` · ${beatsLabel(Math.abs(off))} ${off < 0 ? 'short' : 'too long'}`}
      </p>
    )
    return { addsUp, level, text, count }
  }

  const levelChoices = (bar: number) => (
    <fieldset className="review-levels">
      <legend>Check this bar for:</legend>
      {LEVELS.map((level) => {
        const chosen = levelOf(checks, bar) === level
        return (
          <button
            type="button"
            key={level}
            className={`review-level${chosen ? ' is-chosen' : ''}`}
            aria-pressed={chosen}
            onClick={() => setLevel(bar, level)}
          >
            {LEVEL_NAMES[level]}
            {chosen && state.murasChoice.includes(bar) && <small>Set by Mura</small>}
          </button>
        )
      })}
    </fieldset>
  )

  const pieceChoice = (
    <label className="review-piece">
      Whole piece:
      <select
        value={checks.piece}
        onChange={(event) => setState((s) => ({ ...s, checks: { ...s.checks, piece: event.target.value as Level } }))}
      >
        {PIECE_LEVELS.map((level) => (
          <option key={level} value={level}>
            {LEVEL_NAMES[level]}
          </option>
        ))}
      </select>
    </label>
  )

  // Switching views keeps the bar at the top of the screen
  function show(option: 'scanned' | 'original') {
    if (option === view) return
    setLandOn(topBarRef.current?.() ?? null)
    setView(option)
    setNote(null)
  }

  let panel
  if (selection.kind === 'discard') {
    panel = (
      <>
        <h2 className="review-panel-title">Discard your changes?</h2>
        <p className="scan-note">Everything you changed since tapping Edit goes back to how it was.</p>
        <div className="review-actions review-actions--end">
          <button type="button" className="button-link" onClick={() => select({ kind: 'summary' })}>
            Keep editing
          </button>
          <button type="button" className="button" onClick={onCancel}>
            Discard changes
          </button>
        </div>
      </>
    )
  } else if (note) {
    const accidental = (kind: Accidental, sign: string, label: string) => (
      <button type="button" className="review-icon" aria-label={label} onClick={() => edit((d) => setAccidental(d, note, kind))}>
        {sign}
      </button>
    )
    // A rest has only a length; its whole rest fills the bar, so it can't be dotted
    const rest = isRest(doc, note)
    const { length, dotted } = noteLength(doc, note)
    const { beats, expected } = voiceBeats(doc, note)
    const off = beats - expected
    const addsUp = Math.abs(off) < 1e-9
    const Icon = rest ? RestLengthIcon : NoteLengthIcon
    const names = rest ? REST_NAMES : LENGTH_NAMES
    const canDot = length !== null && !(rest && length === 'whole')
    const lengthButton = (option: Length) => (
      <button
        type="button"
        key={option}
        className={`review-icon review-length${length === option ? ' is-chosen' : ''}`}
        aria-label={names[option]}
        aria-pressed={length === option}
        title={names[option]}
        onClick={() => changeLength(note, option, dotted)}
      >
        <Icon length={option} />
      </button>
    )
    panel = (
      <>
        <div className="review-panel-head">
          <h2 className="review-panel-title">
            {rest ? `Rest in bar ${note.bar}` : `Note in bar ${note.bar}: ${noteName(doc, note)}`}
          </h2>
          <p className={`review-beats${addsUp ? ' is-right' : ' is-off'}`} aria-live="polite">
            {addsUp ? '✓ ' : ''}
            {beatsLabel(beats)} of {beatsLabel(expected)} beats
            {!addsUp && ` · ${beatsLabel(Math.abs(off))} ${off < 0 ? 'short' : 'too long'}`}
          </p>
        </div>
        <p className="scan-note">
          {rest
            ? 'Change how long the rest is (a whole rest fills the bar), add another after it, or turn it into a note.'
            : 'Change its pitch or length, add a note after it, remove it, or turn it into a rest.'}
        </p>
        {!rest && (
          <div className="review-actions" role="group" aria-label="Pitch">
            <span className="review-row-label">Pitch</span>
            <button type="button" className="review-icon" aria-label="Up a step" onClick={() => edit((d) => moveNote(d, note, 1))}>▲</button>
            <button type="button" className="review-icon" aria-label="Down a step" onClick={() => edit((d) => moveNote(d, note, -1))}>▼</button>
            <span className="review-gap" />
            {accidental('sharp', '♯', 'Sharp')}
            {accidental('flat', '♭', 'Flat')}
            {accidental('natural', '♮', 'Natural')}
          </div>
        )}
        <div className="review-actions review-lengths" role="group" aria-label="Length">
          <span className="review-row-label">Length</span>
          {LENGTHS.map(lengthButton)}
          <span className="review-divider" />
          <button
            type="button"
            className={`review-icon review-length${dotted ? ' is-chosen' : ''}`}
            aria-label="Dotted"
            aria-pressed={dotted}
            title="Dotted"
            onClick={() => length && canDot && changeLength(note, length, !dotted)}
          >
            <Icon length="quarter" dotted />
          </button>
        </div>
        <div className="review-actions review-edits" role="group" aria-label="Notes">
          <span className="review-row-label">Notes</span>
          <button type="button" className="review-icon review-text-button" onClick={() => addAfter(note)}>
            <span aria-hidden="true">+</span> Add after
          </button>
          {canSwapRest(doc, note) && (
            <button type="button" className="review-icon review-text-button" onClick={() => editRhythm(note.bar, (d) => swapRest(d, note))}>
              {rest ? 'Make it a note' : 'Make it a rest'}
            </button>
          )}
          {canRemoveNote(doc, note) && (
            <button type="button" className="review-icon review-text-button" onClick={() => remove(note)}>
              Remove
            </button>
          )}
        </div>
        {state.murasChoice.includes(note.bar) && (
          <p className={`review-level-note${addsUp ? ' is-right' : ''}`}>
            {addsUp
              ? `Bar ${note.bar} adds up now, so Mura checks it like the rest of the piece: ${LEVEL_NAMES[levelOf(checks, note.bar)]}.`
              : `Mura checks bar ${note.bar} for ${LEVEL_NAMES[levelOf(checks, note.bar)].toLowerCase()} until its notes add up.`}
          </p>
        )}
        <div className="review-actions review-actions--end">
          {resetButton(note.bar)}
          <button type="button" className="button" onClick={() => setNote(null)}>
            Done
          </button>
        </div>
      </>
    )
  } else if (selection.kind === 'summary' && editing) {
    panel = (
      <div className="review-edit-start">
        <p className="scan-note">Tap a note or rest to change it, or tap a bar to choose how strictly it’s checked.</p>
        {pieceChoice}
      </div>
    )
  } else if (selection.kind === 'summary') {
    // Bars checked differently from the piece, by level: "bar 3 for pitch only", "20 bars for pitch only"
    const set = LEVELS.filter((level) => level !== checks.piece).flatMap((level) => {
      const bars = [...checks.bars].filter(([, l]) => l === level).map(([bar]) => bar)
      if (bars.length === 0) return []
      const which = bars.length === 1 ? `bar ${bars[0]}` : `${bars.length} bars`
      return [level === 'skip' ? `${which}, which ${bars.length === 1 ? 'is' : 'are'} skipped` : `${which} for ${LEVEL_NAMES[level].toLowerCase()}`]
    })
    const piece = checks.piece === 'everything' ? 'every bar fully' : `the piece for ${LEVEL_NAMES[checks.piece].toLowerCase()}`
    panel = (
      <div className="review-summary">
        <div className="scan-ready-mark" aria-hidden="true">✓</div>
        <div className="review-summary-text">
          <h2 className="review-panel-title">
            {open.length === 0 ? `All ${plural(scoped.length, 'item')} checked` : `${plural(open.length, 'item')} still to check`}
          </h2>
          <p className="scan-note">
            Mura will check {set.length ? `${piece}, except ${listed(set)}` : piece}. You can change any bar later.
          </p>
        </div>
        <button type="button" className="button" onClick={finish}>
          Start practising
        </button>
      </div>
    )
  } else if (selection.kind === 'bar') {
    panel = (
      <>
        <h2 className="review-panel-title">Bar {selection.bar}</h2>
        <p className="scan-note">Tap a note or rest to change it.</p>
        {levelChoices(selection.bar)}
        <div className="review-actions review-actions--end">
          {resetButton(selection.bar)}
          <button
            type="button"
            className="button"
            onClick={() => select(!editing && open[0] ? { kind: 'item', id: open[0].id } : { kind: 'summary' })}
          >
            Done
          </button>
        </div>
      </>
    )
  } else if (current?.kind === 'rhythm') {
    // Fixing the rhythm: the outcome is set (fix it, or Mura listens for pitch only),
    // so there are no level choices here, only how far off the bar is
    const { addsUp, level, text, count } = barStatus(current.bars[0])
    panel = (
      <>
        <div className="review-panel-head">
          <h2 className="review-panel-title">{barsLabel(current.bars)} · notes don’t add up</h2>
          {count}
        </div>
        <p className="scan-note">Tap and fix the note or rest whose length looks wrong. It may help to compare with the Original.</p>
        <p className={`review-level-note${addsUp && level === 'everything' ? ' is-right' : ''}`}>{text}</p>
        <div className="review-actions review-actions--end">
          {resetButton(current.bars[0])}
          <button type="button" className="button" onClick={() => check(current.id)}>
            Next bar
          </button>
        </div>
      </>
    )
  } else if (current?.kind === 'fixed') {
    const bar = current.bars[0]
    const fix = state.autoFixed?.find((f) => f.bar === bar)
    const { count, text } = barStatus(bar)
    // Undo and "Use Mura's fix" switch between two known versions of the bar; once
    // the player has changed it in other ways, Reset bar takes their place
    const startFix = state.start?.autoFixed.find((f) => f.bar === bar)
    const asRead = startDoc && startFix ? parseScore(serializeScore(startDoc)) : null
    if (asRead && startFix) setFixUndone(asRead, startFix, true)
    const edited = Boolean(startDoc && asRead && !barMatches(doc, startDoc, bar) && !barMatches(doc, asRead, bar))
    panel = (
      <>
        <div className="review-panel-head">
          <h2 className="review-panel-title">{barsLabel(current.bars)} · fixed by Mura</h2>
          {count}
        </div>
        <p className="scan-note">
          {edited ? text : fix?.undone ? `Back to how Mura first read it. ${text}` : fix ? fixText(fix) : ''}
        </p>
        <div className="review-actions review-actions--end">
          {edited
            ? resetButton(bar)
            : fix && (
                <button type="button" className="button-link" onClick={() => setUndone(fix, !fix.undone)}>
                  {fix.undone ? 'Use Mura’s fix' : 'Undo'}
                </button>
              )}
          <button type="button" className="button" onClick={() => check(current.id)}>
            Next bar
          </button>
        </div>
      </>
    )
  } else if (current?.kind === 'clef') {
    panel = (
      <>
        <h2 className="review-panel-title">
          {barsLabel(current.bars)} · {clefName(current.found)}?
        </h2>
        <p className="scan-note">
          {current.bars.length > 1 ? 'These bars were' : 'This bar was'} read in {clefName(current.found)}, but
          the rest of the piece is in {clefName(current.usual)}. A shadow over the clef can cause this.
        </p>
        <div className="review-actions review-actions--end">
          <button type="button" className="button-link" onClick={() => check(current.id)}>
            {clefName(current.found).replace(/^./, (c) => c.toUpperCase())} is right
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              const copy = parseScore(xml)
              changeClef(copy, current)
              // The starting copy gets the clef too, so "Reset bar" keeps it
              const start = state.start && parseScore(state.start.xml)
              if (start) changeClef(start, current)
              check(current.id, {
                xml: serializeScore(copy),
                start: start && state.start ? { ...state.start, xml: serializeScore(start) } : state.start,
              })
            }}
          >
            Change to {clefName(current.usual)}
          </button>
        </div>
      </>
    )
  } else if (current?.kind === 'multi-rest') {
    const count = restDraft ?? current.count
    panel = (
      <>
        <h2 className="review-panel-title">
          {barsLabel(current.bars)} · a rest for {plural(count, 'bar')}
        </h2>
        <p className="scan-note">
          Mura sometimes misreads the number on long rests. Is {count} right?
        </p>
        <div className="review-actions">
          <button type="button" className="review-icon" aria-label="Fewer bars" onClick={() => setRestDraft(Math.max(2, count - 1))}>−</button>
          <span className="review-count" aria-live="polite">{count}</span>
          <button type="button" className="review-icon" aria-label="More bars" onClick={() => setRestDraft(count + 1)}>+</button>
          <span className="scan-note review-inline">bars</span>
          <span className="review-spacer" />
          <button type="button" className="button" onClick={() => applyRestCount(current, count)}>
            Done
          </button>
        </div>
      </>
    )
  }

  const place = current ? open.findIndex((item) => item.id === current.id) : -1
  const counter = current
    ? place >= 0
      ? `${barsLabel(current.bars)} · ${place + 1} of ${open.length} to check`
      : barsLabel(current.bars) // tapped outside the group being checked
    : open.length
      ? `${plural(open.length, 'item')} to check`
      : 'All checked'

  return (
    <>
      {editing ? (
        <header className="app-header sheet-header">
          <div className="header-left">
            <button type="button" className="button-link" onClick={cancel}>
              Cancel
            </button>
          </div>
          <h1 className="scan-title file-name" title={`Editing: ${name}`}>
            Editing: {name}
          </h1>
          <div className="header-right">
            <button type="button" className="button-link is-strong" onClick={finish}>
              Done
            </button>
          </div>
        </header>
      ) : (
        <header className="app-header sheet-header">
          <div className="header-left">
            <button type="button" className="button-link" onClick={() => onBack?.(state)}>
              <span aria-hidden="true">←</span> Back
            </button>
          </div>
          <h1 className="scan-title">Check your music</h1>
          <div className="header-right">
            <button type="button" className="button-link" onClick={() => select({ kind: 'summary' })}>
              Done
            </button>
          </div>
        </header>
      )}

      {!editing && <div className="review-toolbar">{pieceChoice}</div>}

      <main className="app-main app-main--wide review-main">
        {editing && pages.length > 0 && <ViewDrawer view={view} onShow={show} />}
        {/* The scanned music stays drawn while the original shows, so switching back
            is instant and lands on the same bar instead of redrawing from the top */}
        <div hidden={view !== 'scanned'}>
          <ReviewSheet
            visible={view === 'scanned'}
            landOn={landOn}
            topBarRef={topBarRef}
            xml={xml}
            marks={marks}
            selectedBars={selectedBars}
            labels={labels}
            selectedNote={note ? noteKey(note) : null}
            onBarTap={tapBar}
            onNoteTap={(ref) => {
              setNote(ref)
              setRestDraft(null)
            }}
          />
          {!editing && (
            <p className="review-hint">Tap a note or rest to change it, or tap any bar to choose how strictly it’s checked.</p>
          )}
        </div>
        {view === 'original' && (
          <>
            <OriginalPages
              pages={pages}
              boxes={boxes}
              marks={marks}
              selectedBars={selectedBars}
              onBarTap={tapBar}
              landOn={landOn}
              topBarRef={topBarRef}
            />
            <p className="review-hint">Your page as you brought it in. Fixes are made on the scanned version.</p>
          </>
        )}
      </main>

      {/* Always on screen: which bar, and which version of it, then what to do with it */}
      <section className="review-panel" aria-label="Check this bar">
        {/* Checking steps through the bars, with the view switch in reach; editing has
            neither (the switch is the arrow in the corner instead) */}
        {!editing && (
          <div className="review-panel-top">
            <div className="review-nav">
              <button type="button" className="review-icon" aria-label="Previous bar to check" onClick={() => step(-1)}>‹</button>
              <span aria-live="polite">{counter}</span>
              <button type="button" className="review-icon" aria-label="Next bar to check" onClick={() => step(1)}>›</button>
            </div>
            <div className="review-switch" role="group" aria-label="Show">
              {(['scanned', 'original'] as const).map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={view === option}
                  className={view === option ? 'is-on' : ''}
                  onClick={() => show(option)}
                >
                  {option === 'scanned' ? 'Scanned' : 'Original'}
                </button>
              ))}
            </div>
          </div>
        )}
        {panel}
      </section>
    </>
  )
}
