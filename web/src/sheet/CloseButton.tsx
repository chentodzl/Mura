import { useEffect, useRef, useState } from 'react'
import { useBarPanel } from './useBarPanel'

// Close (×) in the sheet page's top bar. Closing forgets the sheet, so for scanned
// music (the scan and the player's fixes would be lost) it asks first. A MusicXML
// file is still on the player's device, so it closes straight away.
export function CloseButton({ warn, onClose }: { warn: boolean; onClose: () => void }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const stayRef = useRef<HTMLButtonElement>(null)

  useBarPanel(open, setOpen, wrapRef, buttonRef)

  // Start on Stay, the safe choice
  useEffect(() => {
    if (open) stayRef.current?.focus()
  }, [open])

  function stay() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  return (
    <div ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`icon-button${open ? ' is-open' : ''}`}
        aria-label="Close"
        title="Close"
        aria-expanded={warn ? open : undefined}
        onClick={() => (!warn ? onClose() : open ? stay() : setOpen(true))}
      >
        {/* A cross */}
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M18 6 6 18M6 6l12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div className="bar-panel is-left" role="alertdialog" aria-labelledby="close-title" aria-describedby="close-note">
          <h2 id="close-title" className="review-panel-title">
            Close this sheet?
          </h2>
          <p id="close-note" className="scan-note">
            Mura will forget this sheet and all your fixes.
          </p>
          <div className="review-actions review-actions--end">
            <button ref={stayRef} type="button" className="button-link" onClick={stay}>
              Stay
            </button>
            <button type="button" className="button" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
