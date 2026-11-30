// "Check your music": after scanning, step through the bars Murora is unsure about,
// fix what's easy to fix (a clef, a rest count, a note's pitch), and choose how
// strictly each bar is checked. A switch shows the player's own page to compare.

import { useEffect, useMemo, useRef, useState } from 'react'
import { LEVEL_NAMES, LEVELS, PIECE_LEVELS, levelOf, shiftBars, type Level } from './barChecks'
import { OriginalPages } from './OriginalPages'
import { noteKey } from './osmdLayout'
import { pageBoxes } from './pageBoxes'
import { barsLabel, clefName, shiftItems, type ReviewItem } from './reviewItems'
import { finishReview, type ReviewState } from './reviewState'
import { ReviewSheet, type BarMark } from './ReviewSheet'
import type { Anchor, TopBarReader } from './viewAnchor'
import {
  changeClef,
  moveNote,
  noteName,
  parseScore,
  serializeScore,
  setAccidental,
  setRestCount,
  type Accidental,
  type NoteRef,
} from './scoreEdit'

type Selection = { kind: 'item'; id: string } | { kind: 'bar'; bar: number } | { kind: 'summary' }

type Props = {
  initial: ReviewState
  pages: { url: string }[]
  name: string // the sheet's name, without .musicxml
  onChange?: (state: ReviewState) => void // after each fix, so it can be saved
  onBack: (state: ReviewState) => void
  onDone: (file: File) => void
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

export function ReviewScreen({ initial, pages, name, onChange, onBack, onDone }: Props) {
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
  const firstOpen = initial.items.find((item) => !initial.done.includes(item.id))
  const [selection, setSelection] = useState<Selection>(
    firstOpen ? { kind: 'item', id: firstOpen.id } : { kind: 'summary' },
  )

  const { xml, items, done, checks } = state
  const doc = useMemo(() => parseScore(xml), [xml])
  const boxes = useMemo(() => pageBoxes(doc), [doc])
  const open = items.filter((item) => !done.includes(item.id))
  const current = selection.kind === 'item' ? items.find((item) => item.id === selection.id) : undefined

  // Highlights: bars still to check, and a tick on checked ones
  const marks = useMemo(() => {
    const result = new Map<number, BarMark>()
    for (const item of items) {
      const isDone = done.includes(item.id)
      if (isDone) result.set(item.bars[0], 'done')
      else for (const bar of item.bars) result.set(bar, 'unsure')
    }
    return result
  }, [items, done])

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
    const after = { ...state, ...update, done: [...state.done, id] }
    setState(after)
    const from = after.items.find((item) => item.id === id)?.bars[0] ?? 0
    const stillOpen = after.items.filter((item) => !after.done.includes(item.id))
    const next = stillOpen.find((item) => item.bars[0] > from) ?? stillOpen[0]
    select(next ? { kind: 'item', id: next.id } : { kind: 'summary' })
  }

  function step(direction: number) {
    if (open.length === 0) return
    const index = current ? open.findIndex((item) => item.id === current.id) : -1
    const next = open[(index + direction + open.length) % open.length]
    select({ kind: 'item', id: next.id })
  }

  function tapBar(bar: number) {
    const item = open.find((it) => it.bars.includes(bar))
    select(item ? { kind: 'item', id: item.id } : { kind: 'bar', bar })
  }

  function setLevel(bar: number, level: Level) {
    setState((s) => {
      const bars = new Map(s.checks.bars)
      bars.set(bar, level)
      return { ...s, checks: { ...s.checks, bars }, murorasChoice: s.murorasChoice.filter((b) => b !== bar) }
    })
  }

  function applyRestCount(item: Extract<ReviewItem, { kind: 'multi-rest' }>, count: number) {
    if (count === item.count) {
      check(item.id)
      return
    }
    const copy = parseScore(xml)
    const change = setRestCount(copy, item.bars[0], count)
    const updated = shiftItems(items, item.bars[0], change).map((it) =>
      it.id === item.id ? { ...it, count } : it,
    )
    check(item.id, {
      xml: serializeScore(copy),
      items: updated,
      checks: { ...checks, bars: shiftBars(checks.bars, item.bars[0], change) },
      murorasChoice: state.murorasChoice.map((bar) => (bar > item.bars[0] ? bar + change : bar)),
    })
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
            {chosen && state.murorasChoice.includes(bar) && <small>Set by Murora</small>}
          </button>
        )
      })}
    </fieldset>
  )

  let panel
  if (note) {
    const accidental = (kind: Accidental, sign: string, label: string) => (
      <button type="button" className="review-icon" aria-label={label} onClick={() => edit((d) => setAccidental(d, note, kind))}>
        {sign}
      </button>
    )
    panel = (
      <>
        <h2 className="review-panel-title">
          Note in bar {note.bar}: {noteName(doc, note)}
        </h2>
        <p className="scan-note">Move it up or down a step, or add a sharp or flat.</p>
        <div className="review-actions">
          <button type="button" className="review-icon" aria-label="Up a step" onClick={() => edit((d) => moveNote(d, note, 1))}>▲</button>
          <button type="button" className="review-icon" aria-label="Down a step" onClick={() => edit((d) => moveNote(d, note, -1))}>▼</button>
          <span className="review-gap" />
          {accidental('sharp', '♯', 'Sharp')}
          {accidental('flat', '♭', 'Flat')}
          {accidental('natural', '♮', 'Natural')}
          <span className="review-spacer" />
          <button type="button" className="button" onClick={() => setNote(null)}>
            Done
          </button>
        </div>
      </>
    )
  } else if (selection.kind === 'summary') {
    const set = [...checks.bars]
      .filter(([, level]) => level !== checks.piece)
      .sort((a, b) => a[0] - b[0])
      .map(([bar, level]) => `bar ${bar}: ${LEVEL_NAMES[level].toLowerCase()}`)
    const piece = checks.piece === 'everything' ? 'every bar fully' : `the piece for ${LEVEL_NAMES[checks.piece].toLowerCase()}`
    panel = (
      <div className="review-summary">
        <div className="scan-ready-mark" aria-hidden="true">✓</div>
        <div className="review-summary-text">
          <h2 className="review-panel-title">
            {open.length === 0 ? `All ${plural(items.length, 'item')} checked` : `${plural(open.length, 'item')} still to check`}
          </h2>
          <p className="scan-note">
            Murora will check {set.length ? `${piece}, except ${set.join(', ')}` : piece}. You can change any bar later.
          </p>
        </div>
        <button type="button" className="button" onClick={() => onDone(finishReview(state, name))}>
          Start practising
        </button>
      </div>
    )
  } else if (selection.kind === 'bar') {
    panel = (
      <>
        <h2 className="review-panel-title">Bar {selection.bar}</h2>
        <p className="scan-note">Tap a note to change it.</p>
        {levelChoices(selection.bar)}
        <div className="review-actions review-actions--end">
          <button
            type="button"
            className="button"
            onClick={() => select(open[0] ? { kind: 'item', id: open[0].id } : { kind: 'summary' })}
          >
            Done
          </button>
        </div>
      </>
    )
  } else if (current?.kind === 'rhythm') {
    panel = (
      <>
        <h2 className="review-panel-title">{barsLabel(current.bars)} · the notes don’t add up</h2>
        <p className="scan-note">
          They don’t fill the bar’s beats, so Murora may have misread a note’s length. Rhythm is hard to
          fix by hand, so Murora will check this bar for pitch and tempo. Compare it with the Original if
          you like, and tap a note to fix its pitch.
        </p>
        {levelChoices(current.bars[0])}
        <div className="review-actions review-actions--end">
          <button type="button" className="button" onClick={() => check(current.id)}>
            Done with this bar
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
              check(current.id, { xml: serializeScore(copy) })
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
          Murora sometimes misreads the number on long rests. Is {count} right?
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

  const counter = current
    ? `${barsLabel(current.bars)} · ${open.findIndex((item) => item.id === current.id) + 1} of ${open.length} to check`
    : open.length
      ? `${plural(open.length, 'item')} to check`
      : 'All checked'

  return (
    <>
      <header className="app-header sheet-header">
        <div className="header-left">
          <button type="button" className="button-link" onClick={() => onBack(state)}>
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

      <div className="review-toolbar">
        <label className="review-piece">
          Whole piece:
          <select
            value={checks.piece}
            onChange={(event) =>
              setState((s) => ({ ...s, checks: { ...s.checks, piece: event.target.value as Level } }))
            }
          >
            {PIECE_LEVELS.map((level) => (
              <option key={level} value={level}>
                {LEVEL_NAMES[level]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <main className="app-main app-main--wide review-main">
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
          <p className="review-hint">Tap a note to change it, or tap any bar to choose how strictly it’s checked.</p>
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
                onClick={() => {
                  if (option === view) return
                  setLandOn(topBarRef.current?.() ?? null)
                  setView(option)
                  setNote(null)
                }}
              >
                {option === 'scanned' ? 'Scanned' : 'Original'}
              </button>
            ))}
          </div>
        </div>
        {panel}
      </section>
    </>
  )
}
