// Bringing in a PDF or photos: check the pages, read the music, then see what came out.
//
//   pages    the pages found: remove a cover, drag pages into order, add photos
//   reading  each page goes to the scanner in turn (about 20 s a page)
//   failed   a page couldn't be read: retake, remove or try again
//   ready    how many bars came out, and how many Mura is unsure about
//
// The finished score is handed back as a MusicXML File, so the rest of the app
// opens it like any other MusicXML file.
//
// Progress is saved on the device as it goes, so a refresh comes back to the same
// screen (reading carries on from the next page not read yet).

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { PageError, preparePages as realPreparePages, type PreparedPage } from './pages'
import { moveItem, nearestIndex } from './reorder'
import { ScanError, scanPage as realScanPage, type ScanErrorKind, type ScanPage } from './scanClient'
import { SECONDS_PER_PAGE, timeLeftText } from './progress'
import { checkScore, mergePages, type ScoreCheck } from './scoreXml'
import { barsLabel, clefName, type ReviewItem, type ReviewScope } from '../review/reviewItems'
import { ReviewScreen } from '../review/ReviewScreen'
import { finishReview, startReview, type ReviewState } from '../review/reviewState'
import { upgradeChecks } from '../review/barChecks'
import { saveScanPages, saveScanProgress, type SavedScan } from '../storage/scanProgress'

type Page = PreparedPage & { url: string }
type Step = 'preparing' | 'pages' | 'reading' | 'failed' | 'ready' | 'review'
type Failure = { pageId: string; kind: ScanErrorKind }

type Props = {
  files: File[]
  saved?: SavedScan // a scan saved before a refresh, picked up where it was left
  // The music, its original pages in order, and its checking (to carry on editing later)
  onDone: (file: File, pages: Blob[], review: ReviewState) => void
  onCancel: () => void
  // Swappable for tests
  preparePages?: (file: File) => Promise<PreparedPage[]>
  scanPage?: ScanPage
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

function baseName(name: string) {
  return name.replace(/\.[^.]+$/, '') || 'Scanned music'
}

function prepareError(error: unknown) {
  if (error instanceof PageError && error.kind === 'unreadable-pdf') {
    return "Mura can't open this PDF. It may be damaged or password-protected."
  }
  return "Mura can't open this photo. Try a JPG or PNG photo."
}

// If the browser blocks storage (for example in private browsing), scanning still
// works: it just starts over after a refresh.
function ignoreStorageError() {}

export function ScanFlow({
  files,
  saved,
  onDone,
  onCancel,
  preparePages = realPreparePages,
  scanPage = realScanPage,
}: Props) {
  const [step, setStep] = useState<Step>('preparing')
  const [pages, setPages] = useState<Page[]>([])
  const [openError, setOpenError] = useState('')
  const [addError, setAddError] = useState('')
  const [readIds, setReadIds] = useState<string[]>([])
  const [currentStart, setCurrentStart] = useState(0)
  const [now, setNow] = useState(0)
  const [failure, setFailure] = useState<Failure | null>(null)
  // The read music, how it checked out, and the review so far (kept when going back)
  const [result, setResult] = useState<{ check: ScoreCheck; review: ReviewState } | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)

  const results = useRef(new Map<string, string>())
  const abort = useRef<AbortController | null>(null)
  const urls = useRef(new Set<string>())
  const addInput = useRef<HTMLInputElement>(null)
  const replaceId = useRef<string | null>(null)
  const pageRefs = useRef(new Map<string, HTMLElement>())
  // Reading, for picking up a saved scan (that runs once, so it can't depend on read)
  const readRef = useRef<(ordered: Page[]) => Promise<void>>(async () => {})

  const fileName = saved?.fileName ?? files[0]?.name ?? ''
  const isPdf = fileName.toLowerCase().endsWith('.pdf')
  const name = baseName(fileName)

  const withUrls = useCallback((prepared: PreparedPage[]): Page[] => {
    return prepared.map((page) => {
      const url = URL.createObjectURL(page.image)
      urls.current.add(url)
      return { ...page, url }
    })
  }, [])

  const forget = useCallback((page: Page) => {
    URL.revokeObjectURL(page.url)
    urls.current.delete(page.url)
    results.current.delete(page.id)
  }, [])

  // Stop scanning and free the page images when leaving
  useEffect(() => {
    const all = urls.current
    return () => {
      abort.current?.abort()
      for (const url of all) URL.revokeObjectURL(url)
    }
  }, [])

  // A clock for the progress bar while reading
  useEffect(() => {
    if (step !== 'reading') return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [step])

  const finish = useCallback(
    (ordered: Page[]) => {
      const xml = mergePages(ordered.map((page) => results.current.get(page.id)!))
      // What Mura is unsure about counts after its own fixes (16ths read as 32nds)
      const review = startReview(xml)
      setResult({ check: checkScore(review.xml), review })
      setStep('ready')
    },
    [],
  )

  // Read each page not read yet, in order
  const read = useCallback(
    async (ordered: Page[]) => {
      if (ordered.length === 0) {
        onCancel()
        return
      }
      abort.current?.abort()
      const controller = new AbortController()
      abort.current = controller
      setFailure(null)
      setStep('reading')
      setReadIds(ordered.filter((page) => results.current.has(page.id)).map((page) => page.id))
      for (const page of ordered) {
        if (results.current.has(page.id)) continue
        setCurrentStart(Date.now())
        setNow(Date.now())
        try {
          results.current.set(page.id, await scanPage(page.image, controller.signal))
        } catch (error) {
          if (controller.signal.aborted) return
          setFailure({ pageId: page.id, kind: error instanceof ScanError ? error.kind : 'failed' })
          setStep('failed')
          return
        }
        if (controller.signal.aborted) return
        setReadIds((ids) => [...ids, page.id])
      }
      finish(ordered)
    },
    [finish, onCancel, scanPage],
  )
  useEffect(() => {
    readRef.current = read
  }, [read])

  // Find the pages in the picked file(s), or pick up a saved scan
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        if (saved) {
          const restored = withUrls(saved.pages)
          results.current = new Map(Object.entries(saved.results))
          setPages(restored)
          if (saved.step === 'ready' || saved.step === 'review') {
            const xml = mergePages(restored.map((page) => results.current.get(page.id)!))
            const fresh = startReview(xml) // the same as when first read, for the same count
            // A check saved before "Reset bar" gets its starting copy now
            const review = saved.review && {
              ...saved.review,
              start: saved.review.start ?? fresh.start,
              checks: upgradeChecks(saved.review.checks),
            }
            setResult({ check: checkScore(fresh.xml), review: review ?? fresh })
            setStep(saved.step)
          } else if (saved.step === 'reading') {
            void readRef.current(restored)
          } else {
            setStep('pages')
          }
          return
        }
        const prepared: PreparedPage[] = []
        for (const file of files) prepared.push(...(await preparePages(file)))
        if (cancelled) return
        saveScanPages(prepared).catch(ignoreStorageError)
        setPages(withUrls(prepared))
        setStep('pages')
      } catch (error) {
        if (!cancelled) setOpenError(prepareError(error))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [files, saved, preparePages, withUrls])

  // Save where things are after each change. A refresh while reading (or on a page
  // that failed) goes back to reading, which skips the pages already read.
  useEffect(() => {
    if (step === 'preparing' || openError) return
    saveScanProgress({
      fileName,
      step: step === 'failed' ? 'reading' : step,
      order: pages.map((page) => page.id),
      results: Object.fromEntries(results.current),
      review: result?.review ?? null,
    }).catch(ignoreStorageError)
  }, [step, pages, readIds, result, fileName, openError])

  // Each fix on "Check your music", kept as it's made
  const keepReview = useCallback((review: ReviewState) => {
    setResult((current) => (current && current.review !== review ? { ...current, review } : current))
  }, [])

  function cancel() {
    abort.current?.abort()
    onCancel()
  }

  function removePage(id: string) {
    const page = pages.find((p) => p.id === id)
    if (page) forget(page)
    const left = pages.filter((p) => p.id !== id)
    setPages(left)
    if (left.length === 0) onCancel()
    return left
  }

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (picked.length === 0) return
    const replacing = replaceId.current
    replaceId.current = null
    try {
      const prepared: PreparedPage[] = []
      for (const file of picked) prepared.push(...(await preparePages(file)))
      saveScanPages(prepared).catch(ignoreStorageError)
      const added = withUrls(prepared)
      setAddError('')
      if (replacing) {
        // Retake: the new photo takes the failed page's place, then reading carries on
        const old = pages.find((p) => p.id === replacing)
        if (old) forget(old)
        const next = pages.flatMap((p) => (p.id === replacing ? added : [p]))
        setPages(next)
        void read(next)
      } else {
        setPages((current) => [...current, ...added])
      }
    } catch (error) {
      setAddError(prepareError(error))
    }
  }

  function pickPhotos(replacing: string | null) {
    replaceId.current = replacing
    addInput.current?.click()
  }

  // Dragging pages into order (pointer), or moving one with the arrow keys
  function movePage(id: string, to: number) {
    setPages((current) => {
      const from = current.findIndex((p) => p.id === id)
      return from === to || from < 0 ? current : moveItem(current, from, to)
    })
  }

  function startDrag(event: PointerEvent<HTMLElement>, id: string) {
    if ((event.target as HTMLElement).closest('button')) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setDragId(id)
  }

  function drag(event: PointerEvent<HTMLElement>) {
    if (!dragId) return
    const boxes = pages.map((p) => {
      const rect = pageRefs.current.get(p.id)?.getBoundingClientRect()
      return rect ?? { left: 0, top: 0, width: 0, height: 0 }
    })
    const to = nearestIndex(boxes, event.clientX, event.clientY)
    if (to >= 0) movePage(dragId, to)
  }

  function keyMove(event: KeyboardEvent<HTMLElement>, id: string, index: number) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') movePage(id, index - 1)
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') movePage(id, index + 1)
    else return
    event.preventDefault()
  }

  // The finished music goes to the practice page with its original pages, in order
  const done = (file: File, review: ReviewState) => onDone(file, pages.map((page) => page.image), review)

  const title =
    step === 'ready' ? 'Your music is ready' : step === 'pages' || step === 'preparing'
      ? 'Bring in your music'
      : 'Reading your music'

  const header = (
    <header className="app-header sheet-header">
      <div className="header-left">
        <button type="button" className="button-link" onClick={cancel}>
          <span aria-hidden="true">←</span> {step === 'ready' ? 'Close' : 'Cancel'}
        </button>
      </div>
      <h1 className="scan-title">{title}</h1>
      <span />
    </header>
  )

  const hiddenInput = (
    // No "accept" filter, like the main picker: iPads can grey out files otherwise
    <input
      ref={addInput}
      type="file"
      multiple
      hidden
      aria-label="Add a page"
      onChange={addPhotos}
    />
  )

  const thumbnails = (state?: (page: Page, index: number) => string) => (
    <ol className="scan-pages">
      {pages.map((page, index) => {
        const status = state?.(page, index)
        const reading = status === 'Reading…'
        return (
          <li
            key={page.id}
            ref={(element) => {
              if (element) pageRefs.current.set(page.id, element)
              else pageRefs.current.delete(page.id)
            }}
            className={`scan-page${dragId === page.id ? ' is-dragging' : ''}${reading ? ' is-reading' : ''}`}
          >
            <div
              className={`scan-page-image${step === 'pages' ? ' can-drag' : ''}`}
              tabIndex={step === 'pages' ? 0 : undefined}
              aria-label={
                step === 'pages'
                  ? `Page ${index + 1}. Drag, or use the arrow keys, to move it.`
                  : undefined
              }
              onPointerDown={step === 'pages' ? (event) => startDrag(event, page.id) : undefined}
              onPointerMove={step === 'pages' ? drag : undefined}
              onPointerUp={() => setDragId(null)}
              onPointerCancel={() => setDragId(null)}
              onKeyDown={step === 'pages' ? (event) => keyMove(event, page.id, index) : undefined}
            >
              <img src={page.url} alt="" draggable={false} />
              {step === 'pages' && (
                <button
                  type="button"
                  className="scan-remove"
                  aria-label={`Remove page ${index + 1}`}
                  onClick={() => removePage(page.id)}
                >
                  ✕
                </button>
              )}
            </div>
            <span className="scan-page-label">Page {index + 1}</span>
            {status && <span className={`scan-status scan-status--${status === 'Read' ? 'done' : reading ? 'now' : 'wait'}`}>{status}</span>}
          </li>
        )
      })}
      {step === 'pages' && !isPdf && (
        <li className="scan-page">
          <button type="button" className="scan-add" onClick={() => pickPhotos(null)}>
            + Add a page
          </button>
        </li>
      )}
    </ol>
  )

  let body
  if (openError) {
    body = (
      <>
        <p className="file-error" role="alert">
          {openError}
        </p>
        <button type="button" className="button" onClick={onCancel}>
          Back
        </button>
      </>
    )
  } else if (step === 'preparing') {
    body = <p className="scan-note" aria-busy="true">Opening {fileName}…</p>
  } else if (step === 'pages') {
    body = (
      <>
        <h2 className="scan-heading">
          {isPdf ? `${plural(pages.length, 'page')} found in ${fileName}` : 'Your photos, in playing order'}
        </h2>
        <p className="scan-note">
          {isPdf
            ? "Remove any page that isn't music, e.g. a cover. Drag to reorder."
            : 'Add every page of the piece. Drag to reorder.'}
        </p>
        {thumbnails()}
        {addError && (
          <p className="file-error" role="alert">
            {addError}
          </p>
        )}
        <p className="scan-note">Reading takes about {SECONDS_PER_PAGE} seconds a page.</p>
        <button type="button" className="button" onClick={() => void read(pages)}>
          Read the music
        </button>
      </>
    )
  } else if (step === 'reading') {
    const done = readIds.length
    const current = pages.findIndex((page) => !readIds.includes(page.id))
    const elapsed = Math.max(0, (now - currentStart) / 1000)
    const onPage = Math.min(elapsed / SECONDS_PER_PAGE, 0.95)
    const fraction = (done + (current >= 0 ? onPage : 0)) / pages.length
    const secondsLeft = (pages.length - done) * SECONDS_PER_PAGE - Math.min(elapsed, SECONDS_PER_PAGE - 1)
    body = (
      <>
        {thumbnails((page, index) =>
          readIds.includes(page.id) ? 'Read' : index === current ? 'Reading…' : 'Waiting',
        )}
        <div
          className="scan-progress"
          role="progressbar"
          aria-label="Reading progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
        >
          <div style={{ width: `${Math.round(fraction * 100)}%` }} />
        </div>
        <div className="scan-progress-text">
          <span>
            Page {Math.max(1, current + 1)} of {pages.length}
          </span>
          <span>{timeLeftText(secondsLeft)}</span>
        </div>
        <p className="scan-note">
          Keep this screen open while Mura reads. Your file is read and then thrown away,
          never stored.
        </p>
      </>
    )
  } else if (step === 'failed' && failure) {
    const index = pages.findIndex((page) => page.id === failure.pageId)
    const page = pages[index]
    const photo = page?.source === 'photo'
    const message =
      failure.kind === 'no-music'
        ? photo
          ? ["Mura couldn't find music on this photo", 'It may be blurry or too dark. Retake it with the page flat and in good light.']
          : [`Mura couldn't find music on page ${index + 1}`, 'It may be a cover or a page with no music on it.']
        : failure.kind === 'unavailable'
          ? ["Mura couldn't reach the scanner", 'Check your internet connection, then try again.']
          : [`Something went wrong reading page ${index + 1}`, 'Try again, or remove this page.']
    const retake = failure.kind === 'no-music' && photo
    body = (
      <div className="scan-failed" role="alert">
        {page && (
          <div className="scan-page">
            <div className="scan-page-image is-failed">
              <img src={page.url} alt="" />
            </div>
            <span className="scan-status scan-status--failed">Couldn't read</span>
          </div>
        )}
        <div>
          <h2 className="scan-heading">{message[0]}</h2>
          <p className="scan-note">{message[1]}</p>
          <div className="scan-actions">
            {retake ? (
              <button type="button" className="button" onClick={() => pickPhotos(failure.pageId)}>
                Retake photo
              </button>
            ) : (
              <button type="button" className="button" onClick={() => void read(pages)}>
                Try again
              </button>
            )}
            {failure.kind !== 'unavailable' && (
              <button
                type="button"
                className="button-link"
                onClick={() => {
                  const left = removePage(failure.pageId)
                  if (left.length > 0) void read(left)
                }}
              >
                Remove this page
              </button>
            )}
          </div>
        </div>
      </div>
    )
  } else if (step === 'ready' && result) {
    const { bars, unsure } = result.check
    // Skipping the review still keeps Mura's own choices (rhythm problems: pitch only)
    const open = () => done(finishReview(result.review, name), result.review)
    const review = (scope: ReviewScope) => {
      setResult({ ...result, review: { ...result.review, scope } })
      setStep('review')
    }
    // What's still to check, in two groups: the quick checks that matter most, and rhythm
    const left = result.review.items.filter((item) => !result.review.done.includes(item.id))
    const rests = left.filter((item) => item.kind === 'multi-rest')
    const clefs = left.filter((item): item is Extract<ReviewItem, { kind: 'clef' }> => item.kind === 'clef')
    const rhythm = left.filter((item) => item.kind === 'rhythm')
    const important = rests.length + clefs.length
    // Shown until each fix has been looked at; the title keeps the full count
    const fixedLeft = left.some((item) => item.kind === 'fixed')
    const fixed = result.review.items.filter((item) => item.kind === 'fixed')
    const group = (count: number, title: string, text: string, good = false) => (
      <div className="scan-group">
        {good ? (
          <span className="scan-group-count is-fixed" aria-hidden="true">
            ✓
          </span>
        ) : (
          <span className="scan-group-count">{count}</span>
        )}
        <div>
          <h3 className="scan-group-title">{title}</h3>
          <p className="scan-group-text">{text}</p>
        </div>
      </div>
    )
    body = (
      <div className="scan-ready">
        <div className="scan-ready-mark" aria-hidden="true">
          ✓
        </div>
        <h2 className="scan-heading">Read {plural(pages.length, 'page')}</h2>
        <p className="scan-note">
          {plural(bars, 'bar')} ·{' '}
          {unsure.length === 0 ? (
            'Mura is sure about every bar.'
          ) : (
            <>
              Mura is unsure about <span className="scan-chip">{plural(unsure.length, 'bar')}</span>
            </>
          )}
        </p>
        {important > 0 && (
          <section className="scan-card" aria-label="Check first">
            {rests.length > 0 &&
              group(
                rests.length,
                rests.length === 1 ? 'Long rest' : 'Long rests',
                `Confirm the number of bars in ${rests.length === 1 ? 'this rest' : 'each rest'} is right.`,
              )}
            {clefs.length > 0 &&
              group(
                clefs.length,
                clefs.length === 1 ? 'Clef' : 'Clefs',
                clefs.length === 1
                  ? `${barsLabel(clefs[0].bars)} ${clefs[0].bars.length === 1 ? 'was' : 'were'} read in ${clefName(clefs[0].found)}.`
                  : 'Some bars were read in a different clef from the rest of the piece.',
              )}
            <button type="button" className="button scan-card-button" onClick={() => review('important')}>
              {important === 1 ? 'Check' : `Check these ${important}`}
            </button>
          </section>
        )}
        {rhythm.length > 0 && (
          <section className="scan-card" aria-label="Rhythm">
            {group(
              rhythm.length,
              rhythm.length === 1 ? 'Bar where the notes don’t add up' : 'Bars where the notes don’t add up',
              rhythm.length === 1
                ? 'Mura probably misread a note’s length. Fix the rhythm in this bar, or Mura will only listen for the pitch in it.'
                : 'Mura probably misread a note’s length. Fix the rhythm in these bars, or Mura will only listen for the pitch in them.',
            )}
            <button type="button" className="button-link scan-card-link" onClick={() => review('rhythm')}>
              Fix the rhythm
            </button>
          </section>
        )}
        {fixedLeft && (
          <section className="scan-card" aria-label="Fixed by Mura">
            {group(
              fixed.length,
              `Mura fixed ${plural(fixed.length, 'bar')} itself`,
              fixed.length === 1
                ? 'It thinks it misread some note lengths in it.'
                : 'It thinks it misread some note lengths in them.',
              true,
            )}
            <button type="button" className="button-link scan-card-link" onClick={() => review('fixed')}>
              Review the fixes
            </button>
          </section>
        )}
        {important > 0 ? (
          <button type="button" className="button-link scan-skip" onClick={open}>
            Skip and start practising
          </button>
        ) : (
          <button type="button" className="button scan-start" onClick={open}>
            Start practising
          </button>
        )}
      </div>
    )
  }

  if (step === 'review' && result) {
    return (
      <ReviewScreen
        initial={result.review}
        pages={pages.map((page) => ({ url: page.url }))}
        name={name}
        onChange={keepReview}
        onBack={(review) => {
          setResult({ ...result, review })
          setStep('ready')
        }}
        onDone={done}
      />
    )
  }

  return (
    <>
      {header}
      <main className="app-main scan-main">
        {body}
        {hiddenInput}
      </main>
    </>
  )
}
