// The music on the practice page. A scanned sheet also has a Scanned / Original
// switch, like "Check your music", to compare with the player's own pages.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { OriginalPages } from '../review/OriginalPages'
import { SheetView, type SheetInfo } from './SheetView'

type View = 'scanned' | 'original'

type Props = {
  file: File
  pages: Blob[] // the original pages of a scanned sheet, in order (none for MusicXML)
  onReady?: (sheet: SheetInfo) => void
  onError?: () => void
}

const NO_MARKS = new Map()
function noTap() {}

export function PracticeSheet({ file, pages, onReady, onError }: Props) {
  const [view, setView] = useState<View>('scanned')

  // A picture address for each page, freed when the pages change or the sheet closes
  const [urls, setUrls] = useState<{ url: string }[]>([])
  useEffect(() => {
    const made = pages.map((page) => ({ url: URL.createObjectURL(page) }))
    setUrls(made)
    return () => made.forEach(({ url }) => URL.revokeObjectURL(url))
  }, [pages])

  // Both views stay drawn, so each comes back where the player left it
  const scrolls = useRef<Record<View, number>>({ scanned: 0, original: 0 })
  const lastView = useRef(view)
  useLayoutEffect(() => {
    if (lastView.current === view) return
    lastView.current = view
    window.scrollTo(0, scrolls.current[view])
  }, [view])

  function show(next: View) {
    if (next === view) return
    scrolls.current[view] = window.scrollY
    setView(next)
  }

  const hasOriginal = urls.length > 0

  return (
    <>
      {hasOriginal && (
        <div className="practice-toolbar">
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

      {/* Kept laid out at full width while the original shows, so it stays fitted */}
      <div className={view === 'scanned' ? undefined : 'view-kept'} inert={view !== 'scanned'}>
        <SheetView file={file} onReady={onReady} onError={onError} />
      </div>

      {hasOriginal && (
        <div className={view === 'original' ? undefined : 'view-kept'} inert={view !== 'original'}>
          <OriginalPages pages={urls} boxes={[]} marks={NO_MARKS} selectedBars={[]} onBarTap={noTap} />
          <p className="review-hint">Your pages as you brought them in.</p>
        </div>
      )}
    </>
  )
}
