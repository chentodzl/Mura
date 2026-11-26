import { useEffect, useRef, useState } from 'react'
import { Metronome, type Beat } from './metronome'
import { TempoControl } from './TempoControl'
import { clampTempo, DEFAULT_TEMPO } from './tempo'

const COUNT_IN_CHOICES = [
  { bars: 0, label: 'Off' },
  { bars: 1, label: '1 bar' },
  { bars: 2, label: '2 bars' },
]
const DEFAULT_COUNT_IN_BARS = 1
// Silent seconds after Start, to bring the instrument up before the count-in
export const GET_READY_SECONDS = 3

// What the bar shows while running
type Stage =
  | { kind: 'get-ready'; secondsLeft: number }
  | { kind: 'count-in'; beatInBar: number }
  | { kind: 'playing'; beatInBar: number | null } // null before the first click

const STAGE_LABELS = { 'get-ready': 'Get ready', 'count-in': 'Count-in', playing: 'Playing' }

function stageForBeat(beat: Beat): Stage {
  return beat.countingIn
    ? { kind: 'count-in', beatInBar: beat.beatInBar }
    : { kind: 'playing', beatInBar: beat.beatInBar }
}

type Props = {
  beatsPerBar?: number // from the sheet's time signature
}

// The practice controls at the bottom of the sheet page, where they're easiest
// to reach on an iPad on a music stand: tempo, Start, and the count-in.
export function PracticeBar({ beatsPerBar = 4 }: Props) {
  const metronomeRef = useRef<Metronome | null>(null)
  const [running, setRunning] = useState(false)
  const [tempo, setTempo] = useState(DEFAULT_TEMPO)
  const [countInBars, setCountInBars] = useState(DEFAULT_COUNT_IN_BARS)
  const [stage, setStage] = useState<Stage | null>(null)

  // Stop the clicks when the sheet closes
  useEffect(() => () => metronomeRef.current?.dispose(), [])

  function changeTempo(bpm: number) {
    const next = clampTempo(bpm)
    setTempo(next)
    metronomeRef.current?.setTempo(next)
  }

  function toggle() {
    // The metronome is made on the first tap, because browsers only allow sound after one
    const metronome = (metronomeRef.current ??= new Metronome(tempo))
    if (metronome.running) {
      metronome.stop()
      setStage(null)
    } else {
      // With the count-in off there's no pause either: Off will later mean
      // "wait for the first note", which won't need one
      const getReadySeconds = countInBars > 0 ? GET_READY_SECONDS : 0
      metronome.setTempo(tempo)
      metronome.setBeatsPerBar(beatsPerBar)
      metronome.start({
        getReadySeconds,
        countInBars,
        onGetReady: (secondsLeft) => setStage({ kind: 'get-ready', secondsLeft }),
        onBeat: (beat) => setStage(stageForBeat(beat)),
      })
      setStage(
        getReadySeconds > 0
          ? { kind: 'get-ready', secondsLeft: getReadySeconds }
          : { kind: 'playing', beatInBar: null },
      )
    }
    setRunning(metronome.running)
  }

  const shownBeat = stage && stage.kind !== 'get-ready' ? stage.beatInBar : null

  return (
    <footer className="practice-bar">
      {/* Tempo and count-in are locked while running: changing them mid-count would throw you off */}
      <TempoControl tempo={tempo} onChange={changeTempo} disabled={running} />

      <div className="practice-middle">
        {/* Sits to the left of Start/Stop, without moving it off centre */}
        <div className={stage ? `beat-display is-${stage.kind}` : 'beat-display is-idle'}>
          {/* Read out by screen readers when it changes (not on every beat) */}
          <span className="beat-label" role="status">
            {stage && STAGE_LABELS[stage.kind]}
          </span>
          <span className="beat-number" aria-hidden="true">
            {stage?.kind === 'get-ready' && stage.secondsLeft}
            {stage?.kind === 'count-in' && stage.beatInBar}
          </span>
          {/* No dots during the silent pause, so it can't be mistaken for the count-in */}
          <span className="beat-dots" aria-hidden="true">
            {stage?.kind !== 'get-ready' &&
              Array.from({ length: beatsPerBar }, (_, i) => (
                <span key={i} className={shownBeat && i < shownBeat ? 'on' : undefined} />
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
