import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { INSTRUMENTS, isInstrument } from '../pitch/instruments'
import { changeSettings, useSettings } from './settings'

// A settings drawer that slides in from the left. It starts closed every time
// the page loads and only opens when the player taps the gear.
export function SettingsPanel() {
  const [open, setOpen] = useState(false)
  const settings = useSettings()
  const gearRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  const close = useCallback(() => {
    setOpen(false)
    gearRef.current?.focus() // back to where the player was
  }, [])

  // While open: focus the close button, and let Escape close the panel
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  return (
    <>
      <button
        ref={gearRef}
        type="button"
        className="settings-gear"
        aria-label="Settings"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            fill="currentColor"
            d="M18.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L14 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L5.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
          />
        </svg>
      </button>

      {/* Drawn at the top of the page, so it covers the sticky top and bottom bars */}
      {createPortal(
        <>
          <div
            className={`settings-backdrop${open ? ' is-open' : ''}`}
            onClick={close}
            aria-hidden="true"
            data-testid="settings-backdrop"
          />
          <aside
            className="settings-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            hidden={!open}
          >
            <div className="settings-top">
              <h2>Settings</h2>
              <button
                ref={closeRef}
                type="button"
                className="settings-close"
                aria-label="Close settings"
                onClick={close}
              >
                ×
              </button>
            </div>

            <label className="settings-row">
              <span>Instrument</span>
              <select
                value={settings.instrument}
                onChange={(event) => {
                  if (isInstrument(event.target.value)) changeSettings({ instrument: event.target.value })
                }}
              >
                {Object.entries(INSTRUMENTS).map(([value, info]) => (
                  <option key={value} value={value}>
                    {info.name}
                  </option>
                ))}
              </select>
              <small>Mura names each note as it’s written for this saxophone.</small>
            </label>

            <label className="settings-row settings-switch">
              <span className="settings-switch-top">
                <span>Show the note you play</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.showNote}
                  onChange={(event) => changeSettings({ showNote: event.target.checked })}
                />
              </span>
              <small>While practising, shows each note and whether it’s sharp or flat.</small>
            </label>
          </aside>
        </>,
        document.body,
      )}
    </>
  )
}
