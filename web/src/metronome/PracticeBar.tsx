import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Metronome } from './metronome'
import { clampTempo, DEFAULT_TEMPO, MAX_TEMPO, MIN_TEMPO } from './tempo'

// The practice controls at the bottom of the sheet page, where they're easiest
// to reach on an iPad on a music stand. The count-in setting will go on the right.
export function PracticeBar() {
  const metronomeRef = useRef<Metronome | null>(null)
  const [running, setRunning] = useState(false)
  const [tempo, setTempo] = useState(DEFAULT_TEMPO)
  // What's typed in the tempo box, kept apart so half-typed numbers like "1" are allowed
  const [typedTempo, setTypedTempo] = useState(String(DEFAULT_TEMPO))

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
      metronome.start()
    }
    setRunning(metronome.running)
  }

  return (
    <footer className="practice-bar">
      <div className="tempo" role="group" aria-label="Tempo">
        <button
          type="button"
          className="tempo-step"
          aria-label="Slower"
          disabled={tempo <= MIN_TEMPO}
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
          disabled={tempo >= MAX_TEMPO}
          onClick={() => changeTempo(tempo + 1)}
        >
          +
        </button>
      </div>

      <button type="button" className="button start-button" onClick={toggle}>
        {running ? 'Stop' : 'Start'}
      </button>
    </footer>
  )
}
