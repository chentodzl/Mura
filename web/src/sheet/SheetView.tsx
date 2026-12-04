import { useEffect, useRef, useState } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import { beatsPerBar, DEFAULT_BEATS_PER_BAR } from './beatsPerBar'
import { renderFitted, watchWidth } from './fitLines'
import { labelPages } from './pageLabels'
import { applySheetRules } from './sheetRules'

type Status = 'loading' | 'ready' | 'error'

// What the rest of the app needs to know about a drawn sheet
export type SheetInfo = { beatsPerBar: number }

type Props = {
  file: File
  onReady?: (sheet: SheetInfo) => void // the sheet was drawn
  onError?: () => void // the file couldn't be read
}

// Draws a MusicXML file as sheet music. Give it a new `key` for each file,
// so it starts fresh (and shows "Loading") every time.
export function SheetView({ file, onReady, onError }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [beats, setBeats] = useState(DEFAULT_BEATS_PER_BAR)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let osmd: OpenSheetMusicDisplay | undefined
    let cancelled = false
    let stopWatching: (() => void) | undefined

    // OSMD is large, so it's only downloaded once someone opens a sheet
    import('opensheetmusicdisplay')
      .then(async ({ OpenSheetMusicDisplay }) => {
        if (cancelled) return
        const drawing = new OpenSheetMusicDisplay(container, {
          autoResize: false, // Murora re-draws itself on a resize, fitting the lines again
          backend: 'svg',
          drawTitle: true,
          // Start new lines and pages where the original does (MuseScore's breaks), so
          // the sheet looks like the musician's copy. A crowded line is packed tighter
          // to fit (see fitLines), and only wraps if it still can't. Pages stay one
          // long scroll, each with a "Page N" label (redrawn after every resize too).
          newSystemFromXML: true,
          newPageFromXML: true,
          onRender: () => labelPages(container),
        })
        osmd = drawing
        applySheetRules(drawing.EngravingRules)
        await drawing.load(file, file.name)
        if (cancelled) return
        renderFitted(drawing)
        stopWatching = watchWidth(container, () => renderFitted(drawing))
        setBeats(beatsPerBar(osmd))
        setStatus('ready')
      })
      .catch((error: unknown) => {
        // An AbortError only means another file was opened meanwhile
        if (cancelled || (error instanceof Error && error.name === 'AbortError')) return
        setStatus('error')
      })

    return () => {
      cancelled = true
      stopWatching?.()
      osmd?.destroy()
    }
  }, [file])

  useEffect(() => {
    if (status === 'ready') onReady?.({ beatsPerBar: beats })
    if (status === 'error') onError?.()
  }, [status, beats, onReady, onError])

  return (
    <div className="sheet">
      {status === 'loading' && <p className="sheet-status">Loading sheet music…</p>}
      {status === 'error' && (
        <p className="sheet-status sheet-error" role="alert">
          Murora couldn't read this file. Check that it's a MusicXML file.
        </p>
      )}
      <div ref={containerRef} data-testid="sheet-music" />
    </div>
  )
}
