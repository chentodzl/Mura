import { useEffect, useRef, useState } from 'react'
import { formatDuration } from './wav'

// The take kept from the last run: only one, replaced when Start is pressed again
export type LastTake = {
  url: string // the WAV file, held in this browser's memory
  seconds: number
  fileName: string
}

// Sits to the right of Start after Stop (where "Listening" was), so the player
// can hear what they just played, or save it to their device
export function TakeDisplay({ take }: { take: LastTake }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [heard, setHeard] = useState(0) // 0 to 1, how far through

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

  return (
    <div className="take-display">
      <span className="take-label">Last take · {formatDuration(take.seconds)}</span>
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
      <span className="take-progress" aria-hidden="true">
        <span style={{ width: `${heard * 100}%` }} />
      </span>
      <audio
        ref={audio}
        src={take.url}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setHeard(0)
        }}
        onTimeUpdate={(event) => {
          const player = event.currentTarget
          setHeard(player.duration ? player.currentTime / player.duration : 0)
        }}
      />
    </div>
  )
}
