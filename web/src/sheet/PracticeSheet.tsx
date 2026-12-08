// The music on the practice page. A scanned sheet also has a Scanned / Original
// switch, like "Check your music", to compare with the player's own pages. Space is
// tight on an iPad, so the switch hides behind a small arrow in the top right corner
// and slides out when the arrow is tapped.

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

// How long the chosen view stays lit before the switch slides away
export const CLOSE_AFTER_PICK_MS = 300

export function PracticeSheet({ file, pages, onReady, onError }: Props) {
  const [view, setView] = useState<View>('scanned')
  const [switchOpen, setSwitchOpen] = useState(false)
  const drawerRef = useRef<HTMLDivElement>(null)

  // Tapping anywhere else (the music, say) slides the switch away again
  useEffect(() => {
    if (!switchOpen) return
    const closeOutside = (event: PointerEvent) => {
      if (!drawerRef.current?.contains(event.target as Node)) setSwitchOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [switchOpen])

  // After a view is picked, the switch slides away by itself, a moment later
  const [picked, setPicked] = useState(0)
  useEffect(() => {
    if (picked === 0) return
    const timer = setTimeout(() => setSwitchOpen(false), CLOSE_AFTER_PICK_MS)
    return () => clearTimeout(timer)
  }, [picked])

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
    setPicked((count) => count + 1)
    if (next === view) return
    scrolls.current[view] = window.scrollY
    setView(next)
  }

  const hasOriginal = urls.length > 0

  return (
    <>
      {hasOriginal && (
        <div className="practice-toolbar">
          <div ref={drawerRef} className={`view-drawer${switchOpen ? ' is-open' : ''}`}>
            <button
              type="button"
              className="view-drawer-tab"
              aria-label={switchOpen ? 'Hide Scanned or Original' : 'Show Scanned or Original'}
              aria-expanded={switchOpen}
              onClick={() => setSwitchOpen((open) => !open)}
            >
              <span aria-hidden="true">{switchOpen ? '›' : '‹'}</span>
            </button>
            {/* Out of reach (and out of the tab order) while slid away */}
            <div className="view-drawer-slide" inert={!switchOpen}>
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
