import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { sheetFileKind } from './sheet/sheetFile'
import { SettingsPanel } from './settings/SettingsPanel'
import { PracticeBar } from './metronome/PracticeBar'
import { SheetView, type SheetInfo } from './sheet/SheetView'
import { DEFAULT_BEATS_PER_BAR } from './sheet/beatsPerBar'
import { clearOpenSheet, loadOpenSheet, saveOpenSheet } from './storage/openSheet'

const steps = ['1. Bring in your music', '2. Play along', '3. See what to fix']

const fileMessages = {
  scan: 'Reading PDFs and photos is coming soon. For now, open a MusicXML file.',
  unknown: "Murora can't open this file. Try a MusicXML file, a PDF or a photo.",
}

// If the browser blocks storage (for example in private browsing), Murora still
// works: it just won't remember the sheet after a refresh.
function ignoreStorageError() {}

function App() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  // Counts opened files, so the sheet starts fresh even when the same file is opened again
  const [openCount, setOpenCount] = useState(0)
  // True while checking for a sheet saved before a refresh
  const [restoring, setRestoring] = useState(true)
  // From the sheet's time signature, for the metronome's count-in and louder beat 1
  const [beatsPerBar, setBeatsPerBar] = useState(DEFAULT_BEATS_PER_BAR)
  // The piece's title from the sheet, for naming saved takes ('' until drawn, or if none)
  const [sheetTitle, setSheetTitle] = useState('')

  // Bring back the sheet that was open before a refresh
  useEffect(() => {
    let cancelled = false
    loadOpenSheet()
      .then((saved) => {
        if (cancelled || !saved) return
        setFile(saved)
        setSheetTitle('')
        setOpenCount((count) => count + 1)
      })
      .catch(ignoreStorageError)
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
      setSheetTitle(sheet.title)
      if (file) saveOpenSheet(file).catch(ignoreStorageError)
    },
    [file],
  )

  const forgetSheet = useCallback(() => {
    clearOpenSheet().catch(ignoreStorageError)
  }, [])

  function closeSheet() {
    setFile(null)
    setFileError('')
    forgetSheet()
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = '' // lets the same file be picked again
    if (!chosen) return

    const kind = sheetFileKind(chosen.name)
    if (kind !== 'musicxml') {
      setFileError(fileMessages[kind])
      return
    }
    setFileError('')
    setFile(chosen)
    setSheetTitle('')
    setOpenCount((count) => count + 1)
  }

  // No "accept" filter on purpose: iPads can grey out .musicxml files they don't recognise.
  // On phones and iPads this picker also offers Photo Library and Take Photo.
  const fileInput = (
    <input
      ref={inputRef}
      type="file"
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

  return (
    <>
      {file && !restoring ? (
        // Sheet page: file actions (used rarely) sit in a quiet top bar.
        // Practice controls (Start, tempo) are in their own bar at the bottom.
        <header className="app-header sheet-header">
          <div className="header-left">
            <SettingsPanel />
            <button type="button" className="button-link" onClick={closeSheet}>
              <span aria-hidden="true">←</span> Close
            </button>
          </div>
          <h1 className="file-name" title={file.name}>
            {file.name}
          </h1>
          <button
            type="button"
            className="button-link"
            onClick={() => inputRef.current?.click()}
          >
            Open another
          </button>
        </header>
      ) : (
        <header className="app-header">
          <SettingsPanel />
          <img className="logo" src="/favicon.svg" alt="" />
          <span className="wordmark">Murora</span>
        </header>
      )}

      {restoring ? (
        <main className="app-main" aria-busy="true" />
      ) : file ? (
        <>
          <main className="app-main app-main--wide">
            {errorMessage}
            {fileInput}
            <SheetView
              key={openCount}
              file={file}
              onReady={sheetReady}
              onError={forgetSheet}
            />
          </main>
          {/* A new sheet gets a fresh bar, so the clicks stop when another file opens */}
          <PracticeBar
            key={openCount}
            beatsPerBar={beatsPerBar}
            pieceName={sheetTitle || withoutExtension(file.name)}
          />
        </>
      ) : (
        <main className="app-main">
          <section className="hero">
            <h1>
              Practise with a friend <span>who listens.</span>
            </h1>
            <p className="tagline">Murora listens as you play and shows you what to improve.</p>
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

// "Hw1 Scales.mxl" → "Hw1 Scales"
function withoutExtension(fileName: string) {
  return fileName.replace(/\.[^.]+$/, '')
}
