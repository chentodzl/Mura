import { useEffect, useRef, useState } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'
import { beatsPerBar, DEFAULT_BEATS_PER_BAR } from './beatsPerBar'
import { labelPages } from './pageLabels'

type Status = 'loading' | 'ready' | 'error'

// What the rest of the app needs to know about a drawn sheet
export type SheetInfo = {
  beatsPerBar: number
  title: string // the piece's title written in the file, or '' if it has none
}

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
  const [title, setTitle] = useState('')

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let osmd: OpenSheetMusicDisplay | undefined
    let cancelled = false

    // OSMD is large, so it's only downloaded once someone opens a sheet
    import('opensheetmusicdisplay')
      .then(async ({ OpenSheetMusicDisplay }) => {
        if (cancelled) return
        osmd = new OpenSheetMusicDisplay(container, {
          autoResize: true, // re-draw when the screen turns or resizes
          backend: 'svg',
          drawTitle: true,
          // Start new lines and pages where the original does (MuseScore's breaks), so
          // the sheet looks like the musician's copy. A line too wide for a small
          // screen still wraps, so nothing is cut off. Pages stay one long scroll,
          // each with a "Page N" label (redrawn after every resize too).
          newSystemFromXML: true,
          newPageFromXML: true,
          onRender: () => labelPages(container),
        })
        // OSMD leaves paper-sized margins at the top and bottom of each page, which
        // made a page turn look like a whole new sheet. Trim them so the gap is only
        // a little bigger than between two lines.
        osmd.EngravingRules.PageTopMargin = 1
        osmd.EngravingRules.PageBottomMargin = 0
        await osmd.load(file, file.name)
        if (cancelled) return
        osmd.render()
        setBeats(beatsPerBar(osmd))
        setTitle(pieceTitle(osmd, file.name))
        setStatus('ready')
      })
      .catch((error: unknown) => {
        // An AbortError only means another file was opened meanwhile
        if (cancelled || (error instanceof Error && error.name === 'AbortError')) return
        setStatus('error')
      })

    return () => {
      cancelled = true
      osmd?.destroy()
    }
  }, [file])

  useEffect(() => {
    if (status === 'ready') onReady?.({ beatsPerBar: beats, title })
    if (status === 'error') onError?.()
  }, [status, beats, title, onReady, onError])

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

// The title written in the file. OSMD shows the file name when a sheet has no
// title of its own, so that counts as no title.
function pieceTitle(osmd: OpenSheetMusicDisplay, fileName: string): string {
  const title = (osmd.Sheet?.TitleString ?? '').replace(/\s+/g, ' ').trim()
  return title === fileName ? '' : title
}
