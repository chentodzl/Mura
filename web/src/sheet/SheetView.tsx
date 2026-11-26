import { useEffect, useRef, useState } from 'react'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'

type Status = 'loading' | 'ready' | 'error'

type Props = {
  file: File
  onReady?: () => void // the sheet was drawn
  onError?: () => void // the file couldn't be read
}

// Draws a MusicXML file as sheet music. Give it a new `key` for each file,
// so it starts fresh (and shows "Loading") every time.
export function SheetView({ file, onReady, onError }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<Status>('loading')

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
          // Start new lines where the original does (MuseScore's line breaks), so the
          // sheet looks like the musician's copy. A line too wide for a small screen
          // still wraps, so nothing is cut off.
          newSystemFromXML: true,
          newSystemFromNewPageInXML: true,
        })
        await osmd.load(file, file.name)
        if (cancelled) return
        osmd.render()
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
    if (status === 'ready') onReady?.()
    if (status === 'error') onError?.()
  }, [status, onReady, onError])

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
