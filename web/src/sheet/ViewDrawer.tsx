// The Scanned / Original switch for the practice page and for editing there. Space
// is tight on an iPad, so it hides behind a small arrow in the top right corner and
// slides out sideways when the arrow is tapped.

import { useEffect, useRef, useState } from 'react'

export type View = 'scanned' | 'original'

// How long the chosen view stays lit before the switch slides away
export const CLOSE_AFTER_PICK_MS = 300

type Props = {
  view: View
  onShow: (view: View) => void // a view was picked (even the one already showing)
}

export function ViewDrawer({ view, onShow }: Props) {
  const [open, setOpen] = useState(false)
  const drawerRef = useRef<HTMLDivElement>(null)

  // Tapping anywhere else (the music, say) slides the switch away again
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!drawerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  // After a view is picked, the switch slides away by itself, a moment later
  const [picked, setPicked] = useState(0)
  useEffect(() => {
    if (picked === 0) return
    const timer = setTimeout(() => setOpen(false), CLOSE_AFTER_PICK_MS)
    return () => clearTimeout(timer)
  }, [picked])

  return (
    <div className="view-drawer-bar">
      <div ref={drawerRef} className={`view-drawer${open ? ' is-open' : ''}`}>
        <button
          type="button"
          className="view-drawer-tab"
          aria-label={open ? 'Hide Scanned or Original' : 'Show Scanned or Original'}
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
        >
          <span aria-hidden="true">{open ? '›' : '‹'}</span>
        </button>
        {/* Out of reach (and out of the tab order) while slid away */}
        <div className="view-drawer-slide" inert={!open}>
          <div className="review-switch" role="group" aria-label="Show">
            {(['scanned', 'original'] as const).map((option) => (
              <button
                type="button"
                key={option}
                aria-pressed={view === option}
                className={view === option ? 'is-on' : ''}
                onClick={() => {
                  setPicked((count) => count + 1)
                  onShow(option)
                }}
              >
                {option === 'scanned' ? 'Scanned' : 'Original'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
