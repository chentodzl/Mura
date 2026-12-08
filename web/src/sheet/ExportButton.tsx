import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { sheetNameOf } from '../recording/wav'
import { EXTENSION, exportName } from './exportName'

// Export in the practice page's top bar: saves the music as it is now, with all the
// player's fixes, as a MusicXML file. Opening that file in Mura again skips scanning
// and fixing, and other music apps (MuseScore…) open it too. The sheet's file already
// holds the fixes and how strictly each bar is checked (see review/barChecks.ts), so
// exporting only hands it over under the name the player picks.

const SAVED_SHOWN_MS = 2500

function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // Safari may still be reading the file a moment after the click
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function ExportButton({ file }: { file: File }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [missing, setMissing] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  function show() {
    setName(sheetNameOf(file.name))
    setMissing(false)
    setOpen(true)
  }

  function close() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function save() {
    const fileName = exportName(name)
    if (!fileName) {
      setMissing(true)
      inputRef.current?.focus()
      return
    }
    download(file, fileName)
    close()
    setSaved(fileName)
  }

  // While open: start in the name box, and close on Escape or a tap anywhere else
  useEffect(() => {
    if (!open) return
    inputRef.current?.select()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    function onPointer(event: PointerEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(null), SAVED_SHOWN_MS)
    return () => clearTimeout(timer)
  }, [saved])

  return (
    <div className="export" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`export-icon${open ? ' is-open' : ''}`}
        aria-label="Export"
        title="Export"
        aria-expanded={open}
        onClick={() => (open ? close() : show())}
      >
        {/* A download arrow: an arrow into a tray */}
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M12 4v11m-5-5 5 5 5-5M5 19h14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <form
          className="export-panel"
          role="dialog"
          aria-label="Save as a music file"
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <h2 className="review-panel-title">Save as a music file</h2>
          <p className="scan-note">
            A MusicXML file of the music with all your fixes. Open it in Mura next time to skip
            scanning and fixing. It also opens in MuseScore and other music apps.
          </p>
          <label className="export-label" htmlFor="export-name">
            File name
          </label>
          <div className="export-name">
            <input
              ref={inputRef}
              id="export-name"
              type="text"
              value={name}
              aria-invalid={missing}
              aria-describedby={missing ? 'export-missing' : undefined}
              onChange={(event) => {
                setName(event.target.value)
                setMissing(false)
              }}
            />
            <span aria-hidden="true">{EXTENSION}</span>
          </div>
          {missing && (
            <p id="export-missing" className="export-missing">
              Enter a file name first
            </p>
          )}
          <div className="review-actions review-actions--end">
            <button type="button" className="button-link" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="button">
              Save file
            </button>
          </div>
        </form>
      )}

      {saved &&
        createPortal(
          <p className="export-saved" role="status">
            Saved {saved}
          </p>,
          document.body,
        )}
    </div>
  )
}
