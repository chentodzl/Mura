import { useEffect, useRef } from 'react'

export type MicState = 'opening' | 'listening' | 'off'

// Five bars, like a phone's signal icon: more light up as the sound gets louder
const LEVEL_BARS = 5

type Props = {
  state: MicState
  level?: () => number // 0 to 1, read on every frame while listening
}

// Sits to the right of Start/Stop, mirroring the beat display on the left,
// so the player can see Murora is hearing them
export function MicDisplay({ state, level }: Props) {
  const bars = useRef<HTMLSpanElement>(null)

  // Moves the bars on every frame without redrawing the rest of the page
  useEffect(() => {
    if (state !== 'listening' || !level) return
    let frame = 0
    const draw = () => {
      const lit = Math.round(level() * LEVEL_BARS)
      bars.current?.querySelectorAll('span').forEach((bar, i) => bar.classList.toggle('on', i < lit))
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [state, level])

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
          <span className="mic-level" ref={bars} aria-hidden="true">
            {Array.from({ length: LEVEL_BARS }, (_, i) => (
              <span key={i} />
            ))}
          </span>
        </>
      )}
    </div>
  )
}
