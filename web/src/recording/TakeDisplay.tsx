import { useEffect, useRef, useState } from 'react'
import { formatDuration } from './wav'

// The take kept from the last run: only one, replaced when Start is pressed again
export type LastTake = {
  url: string // the WAV file, held in this browser's memory
  seconds: number
  fileName: string
}

// Sits to the right of Start after Stop (where "Listening" was), so the player
// can hear what they just played, move back and forth through it, or save it
export function TakeDisplay({ take }: { take: LastTake }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0) // seconds into the take

  // Stop playing if this take goes away (a new run, or the sheet closes)
  useEffect(() => {
    const player = audio.current
    return () => player?.pause()
  }, [take.url])

  function listen() {
    const player = audio.current
    if (!player) return
    if (playing) player.pause()
    else void player.play()
  }

  // Dragging the bar (or the arrow keys on it) moves through the take, playing or not
  function moveTo(seconds: number) {
    setAt(seconds)
    if (audio.current) audio.current.currentTime = seconds
  }

  const started = playing || at > 0

  return (
    <div className="take-display">
      <span className="take-label">
        {/* Phones show only the times, to fit beside Start */}
        <span className="take-word">Last take · </span>
        {started && `${formatDuration(at)} / `}
        {formatDuration(take.seconds)}
      </span>
      <span className="take-buttons">
        <button type="button" className="take-button" onClick={listen} aria-label={playing ? 'Pause' : 'Listen'}>
          <span className="take-icon" aria-hidden="true">
            {playing ? '❚❚' : '▶'}
          </span>
          <span className="take-text">{playing ? 'Pause' : 'Listen'}</span>
        </button>
        {/* A real download link: the browser saves the file where it saves downloads */}
        <a className="take-button" href={take.url} download={take.fileName} aria-label="Save">
          <span className="take-icon" aria-hidden="true">
            ↓
          </span>
          <span className="take-text">Save</span>
        </a>
      </span>
      <input
        type="range"
        className="take-seek"
        aria-label="Place in the take"
        aria-valuetext={`${formatDuration(at)} of ${formatDuration(take.seconds)}`}
        min={0}
        max={take.seconds}
        step={0.1}
        value={at}
        // How far it's filled, for the bar's colour
        style={{ '--filled': `${(at / take.seconds) * 100}%` } as React.CSSProperties}
        onChange={(event) => moveTo(Number(event.target.value))}
      />
      <audio
        ref={audio}
        src={take.url}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          moveTo(0)
        }}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
      />
    </div>
  )
}
