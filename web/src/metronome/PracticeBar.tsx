import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Metronome, type Beat } from './metronome'
import { clampTempo, DEFAULT_TEMPO, MAX_TEMPO, MIN_TEMPO } from './tempo'

const COUNT_IN_CHOICES = [
  { bars: 0, label: 'Off' },
  { bars: 1, label: '1 bar' },
  { bars: 2, label: '2 bars' },
]
const DEFAULT_COUNT_IN_BARS = 1

type Props = {
  beatsPerBar?: number // from the sheet's time signature
}

// The practice controls at the bottom of the sheet page, where they're easiest
// to reach on an iPad on a music stand: tempo, Start, and the count-in.
export function PracticeBar({ beatsPerBar = 4 }: Props) {
  const metronomeRef = useRef<Metronome | null>(null)
  const [running, setRunning] = useState(false)
  const [tempo, setTempo] = useState(DEFAULT_TEMPO)
  // What's typed in the tempo box, kept apart so half-typed numbers like "1" are allowed
  const [typedTempo, setTypedTempo] = useState(String(DEFAULT_TEMPO))
  const [countInBars, setCountInBars] = useState(DEFAULT_COUNT_IN_BARS)
  // The beat just heard, or null before the first click
  const [beat, setBeat] = useState<Beat | null>(null)

  // Stop the clicks when the sheet closes
  useEffect(() => () => metronomeRef.current?.dispose(), [])

  function changeTempo(bpm: number) {
    const next = clampTempo(bpm)
    setTempo(next)
    setTypedTempo(String(next))
    metronomeRef.current?.setTempo(next)
  }

  // Use the typed tempo, or go back to the last one if it isn't a number
  function applyTypedTempo() {
    const typed = Number(typedTempo)
    changeTempo(typedTempo.trim() === '' || !Number.isFinite(typed) ? tempo : typed)
  }

  function handleTempoKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') event.currentTarget.blur()
  }

  function toggle() {
    // The metronome is made on the first tap, because browsers only allow sound after one
    const metronome = (metronomeRef.current ??= new Metronome(tempo))
    if (metronome.running) {
      metronome.stop()
    } else {
      metronome.setTempo(tempo)
      metronome.setBeatsPerBar(beatsPerBar)
      metronome.start({ countInBars, onBeat: setBeat })
    }
    setBeat(null)
    setRunning(metronome.running)
  }

  // Before the first click, show what's about to happen
  const countingIn = beat ? beat.countingIn : countInBars > 0

  return (
    <footer className="practice-bar">
      {/* Tempo and count-in are locked while running: changing them mid-count would throw you off */}
      <div className="tempo" role="group" aria-label="Tempo">
        <button
          type="button"
          className="tempo-step"
          aria-label="Slower"
          disabled={running || tempo <= MIN_TEMPO}
          onClick={() => changeTempo(tempo - 1)}
        >
          −
        </button>
        <label className="tempo-value">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Beats per minute"
            value={typedTempo}
            disabled={running}
            onChange={(event) => setTypedTempo(event.target.value)}
            onBlur={applyTypedTempo}
            onKeyDown={handleTempoKey}
          />
          <span aria-hidden="true">BPM</span>
        </label>
        <button
          type="button"
          className="tempo-step"
          aria-label="Faster"
          disabled={running || tempo >= MAX_TEMPO}
          onClick={() => changeTempo(tempo + 1)}
        >
          +
        </button>
      </div>

      <div className="practice-middle">
        {/* Always takes up room, so Start/Stop doesn't jump sideways when pressed */}
        <div className={running ? 'beat-display' : 'beat-display is-idle'}>
          {countingIn ? (
            <span className="beat-number" aria-hidden="true">
              {beat?.beatInBar ?? ''}
            </span>
          ) : (
            <span className="beat-status" aria-hidden="true">
              Playing
            </span>
          )}
          <span className="sr-only" role="status">
            {running ? (countingIn ? 'Counting in' : 'Playing') : ''}
          </span>
          <span className="beat-dots" aria-hidden="true">
            {Array.from({ length: beatsPerBar }, (_, i) => (
              <span key={i} className={beat && i < beat.beatInBar ? 'on' : undefined} />
            ))}
          </span>
        </div>
        <button type="button" className="button start-button" onClick={toggle}>
          {running ? 'Stop' : 'Start'}
        </button>
      </div>

      <div className="count-in" role="group" aria-labelledby="count-in-label">
        <span id="count-in-label" className="count-in-label">
          Count-in
        </span>
        <div className="segmented">
          {COUNT_IN_CHOICES.map((choice) => (
            <button
              key={choice.bars}
              type="button"
              aria-pressed={countInBars === choice.bars}
              disabled={running}
              onClick={() => setCountInBars(choice.bars)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      </div>
    </footer>
  )
}
