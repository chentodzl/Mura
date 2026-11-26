import { useEffect, useRef, useState } from 'react'
import { isInTune, type HeardNote } from '../pitch/notes'

export type MicState = 'opening' | 'listening' | 'off'

// Five bars, like a phone's signal icon: more light up as the sound gets louder
const LEVEL_BARS = 5

type Props = {
  state: MicState
  level?: () => number // 0 to 1, read on every frame while listening
  note?: () => HeardNote | null // the note heard right now; leave out to hide it
}

// Sits to the right of Start/Stop, mirroring the beat display on the left, so
// the player can see Murora is hearing them. While a note sounds it shows the
// note and how in tune it is; between notes it shows the loudness bars.
export function MicDisplay({ state, level, note }: Props) {
  const bars = useRef<HTMLSpanElement>(null)
  const [heard, setHeard] = useState<HeardNote | null>(null)

  // Reads the mic on every frame. The bars move without redrawing anything else,
  // and the note only redraws when it changes.
  useEffect(() => {
    if (state !== 'listening') return
    let frame = 0
    const draw = () => {
      const now = note?.() ?? null
      setHeard((shown) =>
        shown?.name === now?.name && shown?.cents === now?.cents ? shown : now,
      )
      const lit = Math.round((level?.() ?? 0) * LEVEL_BARS)
      bars.current?.querySelectorAll('span').forEach((bar, i) => bar.classList.toggle('on', i < lit))
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      setHeard(null)
    }
  }, [state, level, note])

  return (
    <div className={`mic-display is-${state}`}>
      {state === 'opening' && <span className="mic-label">Opening mic…</span>}
      {state === 'off' && <span className="mic-label">Mic off</span>}
      {state === 'listening' && (
        <>
          <span className="mic-label">
            <span className="mic-dot" aria-hidden="true" />
            Listening
          </span>
          {heard ? (
            <NoteMeter note={heard} />
          ) : (
            <span className="mic-level" ref={bars} aria-hidden="true">
              {Array.from({ length: LEVEL_BARS }, (_, i) => (
                <span key={i} />
              ))}
            </span>
          )}
        </>
      )}
    </div>
  )
}

// The written note, a needle from 50 cents flat to 50 cents sharp, and the same
// in words, so it doesn't rely on colour alone
function NoteMeter({ note }: { note: HeardNote }) {
  const inTune = isInTune(note.cents)
  const words = inTune
    ? 'In tune'
    : note.cents > 0
      ? `${note.cents}¢ sharp`
      : `${-note.cents}¢ flat`
  const needleAt = 50 + Math.max(-50, Math.min(50, note.cents)) // 0 to 100%

  return (
    <span className={`note-meter ${inTune ? 'is-in-tune' : 'is-off'}`}>
      <span className="note-name">{note.name}</span>
      <span className="note-tuning">
        <span className="tuning-track" aria-hidden="true">
          <span className="tuning-zone" />
          <span className="tuning-centre" />
          <span className="tuning-needle" style={{ left: `${needleAt}%` }} />
        </span>
        <span className="tuning-words">{words}</span>
      </span>
    </span>
  )
}
