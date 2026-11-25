import { useRef, useState, type ChangeEvent } from 'react'
import { isSheetFile, SHEET_FILE_TYPES } from './sheet/sheetFile'
import { SheetView } from './sheet/SheetView'

const steps = ['1. Bring in your music', '2. Play along', '3. See what to fix']
const fileTypesText = SHEET_FILE_TYPES.join(', ')

function App() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  // Counts opened files, so the sheet starts fresh even when the same file is opened again
  const [openCount, setOpenCount] = useState(0)

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = '' // lets the same file be picked again
    if (!chosen) return

    if (!isSheetFile(chosen.name)) {
      setFileError(`Murora can only open MusicXML files for now (${fileTypesText}).`)
      return
    }
    setFileError('')
    setFile(chosen)
    setOpenCount((count) => count + 1)
  }

  // No "accept" filter on purpose: iPads can grey out .musicxml files they don't recognise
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
      <header className="app-header">
        <img className="logo" src="/favicon.svg" alt="" />
        <span className="wordmark">Murora</span>
      </header>

      {file ? (
        <main className="app-main app-main--wide">
          <div className="sheet-toolbar">
            <h1 className="file-name">{file.name}</h1>
            {openButton('Open another')}
          </div>
          {errorMessage}
          {fileInput}
          <SheetView key={openCount} file={file} />
        </main>
      ) : (
        <main className="app-main">
          <section className="hero">
            <h1>
              Practise with a friend <span>who listens.</span>
            </h1>
            <p className="tagline">Murora listens as you play and shows you what to improve.</p>
            <div className="open-buttons">
              {openButton('Open MusicXML')}
              {/* Scanning isn't connected yet: these two do nothing for now */}
              <button type="button" className="button button--secondary" disabled>
                Open PDF
              </button>
              <button type="button" className="button button--secondary" disabled>
                Take a photo
              </button>
            </div>
            <p className="file-hint">PDF and photo reading are coming soon.</p>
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
