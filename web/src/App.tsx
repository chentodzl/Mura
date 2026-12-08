import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { sheetFileKind } from './sheet/sheetFile'
import { SettingsPanel } from './settings/SettingsPanel'
import { PracticeBar } from './metronome/PracticeBar'
import { sheetNameOf } from './recording/wav'
import type { SheetInfo } from './sheet/SheetView'
import { PracticeSheet } from './sheet/PracticeSheet'
import { ExportButton } from './sheet/ExportButton'
import { DEFAULT_BEATS_PER_BAR } from './sheet/beatsPerBar'
import { ScanFlow } from './scan/ScanFlow'
import { ReviewScreen } from './review/ReviewScreen'
import { editReview, finishReview, type ReviewState } from './review/reviewState'
import { usePageUrls } from './sheet/usePageUrls'
import { clearOpenSheet, loadOpenSheet, saveOpenSheet, saveOpenSheetEdit } from './storage/openSheet'
import { clearScan, loadScan, type SavedScan } from './storage/scanProgress'

const steps = ['1. Bring in your music', '2. Play along', '3. See what to fix']

const UNKNOWN_FILE_MESSAGE = "Mura can't open this file. Try a MusicXML file, a PDF or a photo."

// If the browser blocks storage (for example in private browsing), Mura still
// works: it just won't remember the sheet (or a scan in progress) after a refresh.
function ignoreStorageError() {}

function App() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  // A scanned sheet's original pages (photos or PDF pages), to compare on the practice page
  const [pages, setPages] = useState<Blob[]>([])
  const pageUrls = usePageUrls(pages)
  // A scanned sheet's checking (fixes, bar levels, how Mura first read it), to edit it again
  const [review, setReview] = useState<ReviewState | undefined>(undefined)
  // While editing the sheet from the practice page: what editing started from
  const [editing, setEditing] = useState<ReviewState | null>(null)
  const [fileError, setFileError] = useState('')
  // Counts opened files, so the sheet starts fresh even when the same file is opened again
  const [openCount, setOpenCount] = useState(0)
  // True while checking for a sheet or scan saved before a refresh
  const [restoring, setRestoring] = useState(true)
  // From the sheet's time signature, for the metronome's count-in and louder beat 1
  const [beatsPerBar, setBeatsPerBar] = useState(DEFAULT_BEATS_PER_BAR)
  // A PDF or photos being brought in (scanned), shown instead of the page underneath.
  // After a refresh it's the saved scan, picked up where it was left.
  const [scan, setScan] = useState<{ files: File[]; saved?: SavedScan } | null>(null)

  // Bring back the sheet that was open, and any scan in progress, from before a refresh
  useEffect(() => {
    let cancelled = false
    Promise.all([loadOpenSheet().catch(() => null), loadScan().catch(() => null)])
      .then(([sheet, saved]) => {
        if (cancelled) return
        if (sheet) {
          setFile(sheet.file)
          setPages(sheet.pages)
          setReview(sheet.review)
          setOpenCount((count) => count + 1)
        }
        if (saved) setScan({ files: [], saved })
      })
      .finally(() => {
        if (!cancelled) setRestoring(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Remember a sheet only once it has been drawn, so a broken file isn't brought back
  const sheetReady = useCallback(
    (sheet: SheetInfo) => {
      setBeatsPerBar(sheet.beatsPerBar)
      if (file) saveOpenSheet(file, pages, review).catch(ignoreStorageError)
    },
    [file, pages, review],
  )

  const forgetSheet = useCallback(() => {
    clearOpenSheet().catch(ignoreStorageError)
  }, [])

  function closeSheet() {
    setFile(null)
    setPages([])
    setReview(undefined)
    setFileError('')
    forgetSheet()
  }

  function openSheet(chosen: File, originals: Blob[] = [], checking?: ReviewState) {
    setFileError('')
    setFile(chosen)
    setPages(originals)
    setReview(checking)
    setOpenCount((count) => count + 1)
  }

  // Several photos can be picked at once (one per page); a MusicXML file opens on its own
  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? [])
    event.target.value = '' // lets the same file be picked again
    if (chosen.length === 0) return

    const kinds = chosen.map((picked) => sheetFileKind(picked.name))
    if (kinds[0] === 'musicxml') {
      openSheet(chosen[0])
    } else if (kinds.every((kind) => kind === 'scan')) {
      setFileError('')
      clearScan().catch(ignoreStorageError) // a new scan replaces any earlier one
      setScan({ files: chosen })
    } else {
      setFileError(UNKNOWN_FILE_MESSAGE)
    }
  }

  function leaveScan() {
    clearScan().catch(ignoreStorageError)
    setScan(null)
  }

  // The scanned music opens like any MusicXML file (and is remembered the same way),
  // keeping its original pages
  function scanDone(scanned: File, originals: Blob[], checking: ReviewState) {
    leaveScan()
    openSheet(scanned, originals, checking)
  }

  // Editing the sheet again carries on from its checking (or, for a sheet saved
  // before that was kept, from its music)
  async function startEditing() {
    if (!file) return
    setEditing(review ? editReview(review.xml, review) : editReview(await file.text()))
  }

  // Each edit is saved straight away, so a refresh keeps it
  const saveEdit = useCallback(
    (state: ReviewState) => {
      if (file) saveOpenSheetEdit(finishReview(state, sheetNameOf(file.name)), state).catch(ignoreStorageError)
    },
    [file],
  )

  // Throws the edits away: each one was saved as it was made, so the sheet as it was
  // before editing is saved again
  function cancelEditing() {
    if (file) saveOpenSheet(file, pages, review).catch(ignoreStorageError)
    setEditing(null)
  }

  function doneEditing(edited: File, state: ReviewState) {
    setFile(edited)
    setReview(state)
    setEditing(null)
  }

  // No "accept" filter on purpose: iPads can grey out .musicxml files they don't recognise.
  // On phones and iPads this picker also offers Photo Library and Take Photo.
  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      multiple
      hidden
      aria-label="Sheet music file"
      onChange={handleFileChange}
    />
  )

  const openButton = (label: string) => (
    <button type="button" className="button" onClick={() => inputRef.current?.click()}>
      {label}
    </button>
  )

  const errorMessage = fileError && (
    <p className="file-error" role="alert">
      {fileError}
    </p>
  )

  if (scan) {
    return <ScanFlow files={scan.files} saved={scan.saved} onDone={scanDone} onCancel={leaveScan} />
  }

  return (
    <>
      {editing ? null : file && !restoring ? (
        // Sheet page: file actions (used rarely) sit in a quiet top bar.
        // Practice controls (Start, tempo) are in their own bar at the bottom.
        <header className="app-header sheet-header">
          <div className="header-left">
            <SettingsPanel />
            <button
              type="button"
              className="icon-button"
              aria-label="Close"
              title="Close"
              onClick={closeSheet}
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
          </div>
          <h1 className="file-name" title={file.name}>
            {file.name}
          </h1>
          <div className="header-right">
            {/* Only scanned music can be edited (MusicXML files come from music software) */}
            {pages.length > 0 && (
              <>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Edit"
                  title="Edit"
                  onClick={startEditing}
                >
                  {/* A pencil */}
                  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                    <path
                      d="M4 20h4L18.5 9.5a2.83 2.83 0 1 0-4-4L4 16v4M13.5 6.5l4 4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                {/* Saves the fixed music, so the player needn't scan and fix it again */}
                <ExportButton file={file} />
              </>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label="Open another"
              title="Open another"
              onClick={() => inputRef.current?.click()}
            >
              {/* An open folder: opening a file */}
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path
                  d="M5 19l2.76-7.35a1 1 0 0 1 .94-.65H21a1 1 0 0 1 .99 1.16l-1 5.21A2 2 0 0 1 19.03 19H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </header>
      ) : (
        <header className="app-header">
          <SettingsPanel />
          <img className="logo" src="/favicon.svg" alt="" />
          <span className="wordmark">Mura</span>
        </header>
      )}

      {restoring ? (
        <main className="app-main" aria-busy="true" />
      ) : file ? (
        <>
          {editing ? (
            <ReviewScreen
              mode="edit"
              initial={editing}
              pages={pageUrls}
              name={sheetNameOf(file.name)}
              onChange={saveEdit}
              onDone={doneEditing}
              onCancel={cancelEditing}
            />
          ) : (
            <main className="app-main app-main--wide">
              {errorMessage}
              {fileInput}
              <PracticeSheet
                key={openCount}
                file={file}
                pages={pages}
                onReady={sheetReady}
                onError={forgetSheet}
              />
            </main>
          )}
          {/* A new sheet gets a fresh bar, so the clicks stop when another file opens.
              While editing it's only hidden, keeping the tempo and the last take. */}
          <PracticeBar
            key={openCount}
            beatsPerBar={beatsPerBar}
            sheetName={sheetNameOf(file.name)}
            hidden={editing !== null}
          />
        </>
      ) : (
        <main className="app-main">
          <section className="hero">
            <h1>
              Practise with a friend <span>who listens.</span>
            </h1>
            <p className="tagline">Mura listens as you play and shows you what to improve.</p>
            {openButton('Open sheet music')}
            <p className="file-hint">MusicXML, PDF or photo</p>
            {errorMessage}
            {fileInput}
          </section>

          <ol className="steps">
            {steps.map((step) => (
              <li key={step}>
                <h2>{step}</h2>
              </li>
            ))}
          </ol>
        </main>
      )}
    </>
  )
}

export default App
