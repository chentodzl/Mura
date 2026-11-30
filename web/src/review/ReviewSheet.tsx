// The scanned sheet on the review screen: OSMD draws the music, and boxes over it
// mark the bars Murora is unsure about, the selected bar, and each bar's checking
// level. A tap on a note picks that note; a tap anywhere else in a bar picks the bar.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import { labelPages } from '../sheet/pageLabels'
import { applySheetRules } from '../sheet/sheetRules'
import { barAt, parseNoteKey, readLayout, type OsmdLike, type SheetLayout } from './osmdLayout'
import { parseScore, type NoteRef } from './scoreEdit'

export type BarMark = 'unsure' | 'done'

type Props = {
  xml: string
  visible?: boolean // false while the original pages show instead (the drawing is kept)
  marks: Map<number, BarMark>
  selectedBars: number[]
  labels: Map<number, string> // checking level shown above a bar, when not "Check everything"
  selectedNote: string | null
  onBarTap: (bar: number) => void
  onNoteTap: (ref: NoteRef) => void
}

const EMPTY: SheetLayout = { bars: new Map(), notes: new Map() }

export function ReviewSheet({
  xml,
  visible = true,
  marks,
  selectedBars,
  labels,
  selectedNote,
  onBarTap,
  onNoteTap,
}: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const osmdRef = useRef<OpenSheetMusicDisplay | null>(null)
  const docRef = useRef<Document>(parseScore(xml))
  const drawnXml = useRef<string | null>(null)
  const [layout, setLayout] = useState<SheetLayout>(EMPTY)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  // Re-reads where everything was drawn (after each drawing, and after a resize).
  // It only uses refs, so the same function works for the whole life of the sheet.
  const measure = useCallback(() => {
    const container = containerRef.current
    const wrapper = wrapperRef.current
    if (!container || !wrapper || !osmdRef.current) return
    labelPages(container)
    setLayout(readLayout(osmdRef.current as unknown as OsmdLike, docRef.current, wrapper))
  }, [])

  // Draw the music, and again after every edit, keeping the page where it was.
  // A fix made while hidden is drawn once the music shows again (OSMD can't lay
  // out music it can't see).
  useEffect(() => {
    if (!visible || drawnXml.current === xml) return
    let cancelled = false
    docRef.current = parseScore(xml)
    ;(async () => {
      try {
        const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay')
        if (cancelled || !containerRef.current) return
        if (!osmdRef.current) {
          const osmd = new OpenSheetMusicDisplay(containerRef.current, {
            autoResize: true,
            backend: 'svg',
            drawTitle: true,
            newSystemFromXML: true,
            newPageFromXML: true,
            onRender: measure,
          })
          applySheetRules(osmd.EngravingRules)
          osmdRef.current = osmd
        }
        const scrollY = window.scrollY
        await osmdRef.current.load(xml)
        if (cancelled) return
        osmdRef.current.render()
        window.scrollTo(0, scrollY)
        drawnXml.current = xml
        measure()
        setStatus('ready')
      } catch {
        if (!cancelled) setStatus('error')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [xml, visible, measure])

  useEffect(() => () => osmdRef.current?.destroy(), [])

  // Bring the selected bar into view, above the panel at the bottom of the screen.
  // Glide when only the selection changed; jump after a redraw (which would
  // otherwise stop the glide halfway) or when switching back from the original.
  const first = selectedBars[0]
  const lastLayout = useRef(layout)
  const wasVisible = useRef(visible)
  useLayoutEffect(() => {
    const redrawn = lastLayout.current !== layout
    const shown = visible && !wasVisible.current
    lastLayout.current = layout
    wasVisible.current = visible
    if (!visible) return
    const box = first ? layout.bars.get(first) : undefined
    const wrapper = wrapperRef.current
    if (!box || !wrapper) return
    const top = wrapper.getBoundingClientRect().top + box.top
    const visibleBottom = window.innerHeight * 0.55
    if (top < 80 || top + box.height > visibleBottom) {
      window.scrollTo({
        top: window.scrollY + top - window.innerHeight * 0.2,
        behavior: redrawn || shown ? 'auto' : 'smooth',
      })
    }
  }, [first, layout, visible])

  function tap(event: MouseEvent<HTMLDivElement>) {
    const noteElement = (event.target as Element).closest('[data-note]')
    if (noteElement) {
      onNoteTap(parseNoteKey(noteElement.getAttribute('data-note')!))
      return
    }
    const origin = wrapperRef.current!.getBoundingClientRect()
    const bar = barAt(layout, event.clientX - origin.left, event.clientY - origin.top)
    if (bar) onBarTap(bar)
  }

  const noteBox = selectedNote ? layout.notes.get(selectedNote) : undefined

  return (
    <div className="sheet review-sheet">
      {status === 'loading' && <p className="sheet-status">Drawing the music…</p>}
      {status === 'error' && (
        <p className="sheet-status sheet-error" role="alert">
          Murora couldn't draw this music.
        </p>
      )}
      <div ref={wrapperRef} className="review-sheet-area" onClick={tap}>
        <div ref={containerRef} data-testid="review-music" />
        {[...layout.bars].map(([bar, box]) => {
          const mark = marks.get(bar)
          const selected = selectedBars.includes(bar)
          const label = labels.get(bar)
          if (!mark && !selected && !label) return null
          return (
            <div
              key={bar}
              className={`review-bar${mark === 'unsure' ? ' is-unsure' : ''}${selected ? ' is-selected' : ''}`}
              style={{ left: box.left - 3, top: box.top - 14, width: box.width + 6, height: box.height + 20 }}
            >
              {(label || mark === 'done') && (
                <span className="review-bar-tags">
                  {label && <span className="review-bar-label">{label}</span>}
                  {mark === 'done' && <span className="review-bar-done" aria-label={`Bar ${bar} checked`}>✓</span>}
                </span>
              )}
            </div>
          )
        })}
        {noteBox && (
          <div
            className="review-note-ring"
            style={{
              left: noteBox.left + noteBox.width / 2 - 14,
              top: noteBox.top + noteBox.height / 2 - 14,
            }}
          />
        )}
      </div>
    </div>
  )
}
