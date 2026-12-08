import { useCallback, useEffect, useRef, useState } from 'react'
import { MicDialog, type MicDialogKind } from '../recording/MicDialog'
import { MicDisplay, type MicState } from '../recording/MicDisplay'
import { TakeDisplay, type LastTake } from '../recording/TakeDisplay'
import { encodeWav, takeFileName } from '../recording/wav'
import { micExplained, openMicrophone, rememberMicExplained } from '../recording/microphone'
import { PITCH_SLICE_LENGTH, Recorder, type Recording } from '../recording/recorder'
import type { Instrument } from '../pitch/instruments'
import { NoteSmoother, PitchReader } from '../pitch/pitchReader'
import { useSettings } from '../settings/settings'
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

// One run from Start to Stop: what the mic heard, and when the music started.
// Both times are on the same audio clock as the clicks.
export type Take = {
  audio: Recording
  musicStartTime: number // when the first beat after the count-in played
}

// Shorter than this (stopped during the get-ready pause, say) isn't worth keeping
const SHORTEST_TAKE_SECONDS = 0.5

type Props = {
  beatsPerBar?: number // from the sheet's time signature
  sheetName?: string // the sheet's file name without its ending, to name saved takes
  onTake?: (take: Take) => void // after Stop, when the mic was listening
  // Hidden while the sheet is being edited: practice stops, but the tempo, count-in
  // and last take are kept for when the player comes back
  hidden?: boolean
}

// The practice controls at the bottom of the sheet page, where they're easiest
// to reach on an iPad on a music stand: tempo, Start, and the count-in.
export function PracticeBar({ beatsPerBar = 4, sheetName = 'Mura', onTake, hidden = false }: Props) {
  // The metronome and the recorder share one audio clock, so every sound the
  // player makes can be lined up with every click
  const contextRef = useRef<AudioContext | null>(null)
  const metronomeRef = useRef<Metronome | null>(null)
  const recorderRef = useRef<Recorder | null>(null)
  // Finds the note in the mic's sound; made fresh for each run
  const pitchRef = useRef<{ reader: PitchReader; smoother: NoteSmoother; instrument: Instrument } | null>(null)
  const { showNote, instrument } = useSettings()
  const musicStartRef = useRef(0)
  const startedAtRef = useRef<Date | null>(null) // when this run started, to name its take
  // Only the last take is kept, in memory: Start replaces it, closing the sheet forgets it
  const [lastTake, setLastTake] = useState<LastTake | null>(null)
  const lastTakeUrlRef = useRef<string | null>(null)
  const closedRef = useRef(false)
  const [running, setRunning] = useState(false)
  const [tempo, setTempo] = useState(DEFAULT_TEMPO)
  const [countInBars, setCountInBars] = useState(DEFAULT_COUNT_IN_BARS)
  const [stage, setStage] = useState<Stage | null>(null)
  const [mic, setMic] = useState<MicState | null>(null)
  const [dialog, setDialog] = useState<MicDialogKind | null>(null)

  // Stop the clicks and free the microphone when the sheet closes
  useEffect(() => {
    closedRef.current = false
    return () => {
      closedRef.current = true
      recorderRef.current?.stop()
      recorderRef.current = null
      metronomeRef.current?.dispose()
      metronomeRef.current = null
      contextRef.current = null
      if (lastTakeUrlRef.current) URL.revokeObjectURL(lastTakeUrlRef.current)
    }
  }, [])

  const audioContext = useCallback(() => (contextRef.current ??= new AudioContext()), [])
  const micLevel = useCallback(() => recorderRef.current?.level() ?? 0, [])
  const heardNote = useCallback(() => {
    const recorder = recorderRef.current
    if (!recorder) return null
    // A new instrument (changed in the settings) gets a fresh reader for its range
    if (pitchRef.current?.instrument !== instrument) {
      pitchRef.current = {
        reader: new PitchReader(PITCH_SLICE_LENGTH, instrument),
        smoother: new NoteSmoother(instrument),
        instrument,
      }
    }
    const hz = pitchRef.current.reader.read(recorder.pitchSound(), recorder.sampleRate)
    return pitchRef.current.smoother.update(hz, performance.now())
  }, [instrument])
  const closeDialog = useCallback(() => setDialog(null), [])

  function changeTempo(bpm: number) {
    const next = clampTempo(bpm)
    setTempo(next)
    metronomeRef.current?.setTempo(next)
  }

  function toggle() {
    if (running) return stop()
    if (mic === 'opening') return // still waiting on the browser
    // Wake the sound while still inside the tap: browsers (Safari especially)
    // only allow sound after one, and asking for the mic below takes a moment
    void audioContext().resume()
    if (micExplained()) void startListening()
    else setDialog('explain')
  }

  function allowMic() {
    rememberMicExplained()
    setDialog(null)
    void audioContext().resume()
    void startListening()
  }

  function metronomeOnly() {
    setDialog(null)
    startMetronome('off')
  }

  async function startListening() {
    setMic('opening')
    const result = await openMicrophone()
    if (closedRef.current) {
      if ('stream' in result) stopTracks(result.stream)
      return
    }
    if ('problem' in result) {
      setMic(null)
      setDialog(result.problem)
      return
    }
    try {
      const recorder = await Recorder.start(audioContext(), result.stream)
      if (closedRef.current) {
        recorder.stop()
        return
      }
      recorderRef.current = recorder
      pitchRef.current = null // a new run starts without the last run's note
    } catch {
      stopTracks(result.stream)
      if (closedRef.current) return
      setMic(null)
      setDialog('failed')
      return
    }
    startMetronome('listening')
  }

  function startMetronome(micState: MicState) {
    // The metronome is made on the first tap, because browsers only allow sound after one
    const metronome = (metronomeRef.current ??= new Metronome(tempo, audioContext))
    // With the count-in off there's no pause either: Off will later mean
    // "wait for the first note", which won't need one
    const getReadySeconds = countInBars > 0 ? GET_READY_SECONDS : 0
    metronome.setTempo(tempo)
    metronome.setBeatsPerBar(beatsPerBar)
    keepTake(null) // a new run replaces the last take
    startedAtRef.current = new Date()
    musicStartRef.current = metronome.start({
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
    setMic(micState)
    setRunning(true)
  }

  function stop() {
    metronomeRef.current?.stop()
    const recorder = recorderRef.current
    recorderRef.current = null
    if (recorder) {
      const audio = recorder.stop()
      onTake?.({ audio, musicStartTime: musicStartRef.current })
      const seconds = audio.samples.length / audio.sampleRate
      if (seconds >= SHORTEST_TAKE_SECONDS) {
        keepTake({
          url: URL.createObjectURL(encodeWav(audio.samples, audio.sampleRate)),
          seconds,
          fileName: takeFileName(sheetName, startedAtRef.current ?? new Date()),
        })
      }
    }
    setStage(null)
    setMic(null)
    setRunning(false)
  }

  // Practice stops when the bar is hidden (Edit was tapped mid-run)
  const stopRef = useRef(stop)
  useEffect(() => {
    stopRef.current = stop
  })
  useEffect(() => {
    if (hidden && running) stopRef.current()
  }, [hidden, running])

  // Frees the old take's memory before keeping the new one (or none)
  function keepTake(take: LastTake | null) {
    if (lastTakeUrlRef.current) URL.revokeObjectURL(lastTakeUrlRef.current)
    lastTakeUrlRef.current = take?.url ?? null
    setLastTake(take)
  }

  const shownBeat = stage && stage.kind !== 'get-ready' ? stage.beatInBar : null

  return (
    <footer className="practice-bar" hidden={hidden}>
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
        {/* Sits to the right of Start/Stop, the same way */}
        {mic ? (
          <MicDisplay state={mic} level={micLevel} note={showNote ? heardNote : undefined} />
        ) : (
          lastTake && <TakeDisplay take={lastTake} />
        )}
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
      {dialog && (
        <MicDialog
          kind={dialog}
          onUseMic={allowMic}
          onMetronomeOnly={metronomeOnly}
          onClose={closeDialog}
        />
      )}
    </footer>
  )
}

function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop()
}
