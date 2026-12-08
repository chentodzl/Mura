// The music on the practice page. A scanned sheet also has a Scanned / Original
// switch (behind a small arrow in the corner), like "Check your music", to compare
// with the player's own pages.

import { useLayoutEffect, useRef, useState } from 'react'
import { OriginalPages } from '../review/OriginalPages'
import { SheetView, type SheetInfo } from './SheetView'
import { usePageUrls } from './usePageUrls'
import { ViewDrawer, type View } from './ViewDrawer'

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
  const urls = usePageUrls(pages)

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
      {hasOriginal && <ViewDrawer view={view} onShow={show} />}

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
