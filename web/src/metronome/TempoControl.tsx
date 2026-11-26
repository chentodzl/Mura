import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent } from 'react'
import { TapTempo } from './tapTempo'
import { MAX_TEMPO, MIN_TEMPO } from './tempo'

type Props = {
  tempo: number
  onChange: (bpm: number) => void // gets any number; the parent keeps it in range
  disabled?: boolean // locked while the metronome runs
}

// Space taps the tempo, except while typing in a box
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

function tapHint(taps: number): string {
  if (taps === 0) return 'Tap 2 or more times'
  if (taps === 1) return 'Keep tapping…'
  return `From your last ${taps} taps`
}

// The tempo part of the practice bar: − 90 +. Tapping the number opens a small
// panel to type a tempo or tap one in, so the bar itself stays simple.
// On a computer, the space bar taps the tempo while stopped, with the panel open or not.
export function TempoControl({ tempo, onChange, disabled = false }: Props) {
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  // What's being typed, or null to show the tempo. Kept apart so half-typed
  // numbers like "1" are allowed until the box is left.
  const [typed, setTyped] = useState<string | null>(null)
  const [tapTempo] = useState(() => new TapTempo())
  const [tapCount, setTapCount] = useState(0)
  const panelOpen = open && !disabled

  function tap(time: number) {
    const bpm = tapTempo.tap(time)
    setTapCount(tapTempo.count)
    if (bpm !== null) onChange(bpm)
  }

  function applyTyped() {
    if (typed === null) return
    const number = Number(typed)
    if (typed.trim() !== '' && Number.isFinite(number)) onChange(number)
    setTyped(null)
  }

  function handleTypedKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') event.currentTarget.blur()
  }

  function handlePadKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat) tap(event.timeStamp)
    }
  }

  const onSpaceDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.code !== 'Space' || event.altKey || event.ctrlKey || event.metaKey) return
    if (isTyping(event.target)) return
    // Stops the page scrolling, and stops space pressing whichever button was clicked
    // last (while running, that would be Stop: an accidental stop mid-practice)
    event.preventDefault()
    if (!disabled && !event.repeat) tap(event.timeStamp)
  })

  // The space bar taps the tempo while stopped, and does nothing while running
  useEffect(() => {
    const onKeyUp = (event: globalThis.KeyboardEvent) => {
      if (event.code === 'Space' && !isTyping(event.target)) event.preventDefault()
    }
    document.addEventListener('keydown', onSpaceDown)
    document.addEventListener('keyup', onKeyUp)
    return () => {
      document.removeEventListener('keydown', onSpaceDown)
      document.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  // Close the panel on a tap outside it, or on Escape
  useEffect(() => {
    if (!panelOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [panelOpen])

  return (
    <div className="tempo" role="group" aria-label="Tempo" ref={rootRef}>
      <button
        type="button"
        className="tempo-step"
        aria-label="Slower"
        disabled={disabled || tempo <= MIN_TEMPO}
        onClick={() => onChange(tempo - 1)}
      >
        −
      </button>
      <button
        type="button"
        className={panelOpen ? 'tempo-number is-open' : 'tempo-number'}
        aria-label={`Tempo ${tempo} BPM`}
        aria-expanded={panelOpen}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <span className="tempo-number-value">{tempo}</span>
        <span className="tempo-number-unit" aria-hidden="true">
          BPM ▾
        </span>
      </button>
      <button
        type="button"
        className="tempo-step"
        aria-label="Faster"
        disabled={disabled || tempo >= MAX_TEMPO}
        onClick={() => onChange(tempo + 1)}
      >
        +
      </button>

      {panelOpen && (
        <div id={panelId} className="tempo-panel" role="dialog" aria-label="Set the tempo">
          <label className="tempo-type">
            Type a tempo
            <input
              type="text"
              inputMode="numeric"
              aria-label="Beats per minute"
              value={typed ?? String(tempo)}
              onChange={(event) => setTyped(event.target.value)}
              onBlur={applyTyped}
              onKeyDown={handleTypedKey}
            />
          </label>
          {/* Counts the moment the finger lands (pointer down), not when it lifts */}
          <button
            type="button"
            className="tap-pad"
            onPointerDown={(event) => tap(event.timeStamp)}
            onKeyDown={handlePadKey}
          >
            Tap to the beat
            <small>{tapHint(tapCount)}</small>
          </button>
          <button type="button" className="button-link tempo-done" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>
      )}
    </div>
  )
}
