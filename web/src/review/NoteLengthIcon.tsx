// Note symbols for the length buttons, drawn in the engraved style of printed music
// (slanted noteheads, curved flags), like the ones in notation apps.

import { useId } from 'react'
import type { Length } from './scoreEdit'

const FLAGS: Record<Length, number> = { '32nd': 3, '16th': 2, eighth: 1, quarter: 0, half: 0, whole: 0 }

export function NoteLengthIcon({ length, dotted = false }: { length: Length; dotted?: boolean }) {
  const hole = useId() // the half and whole notes' open middle
  const width = dotted ? 30 : 26
  return (
    <svg width={width} height="34" viewBox={`0 0 ${width} 44`} aria-hidden="true" className="note-length-icon">
      {length === 'whole' ? (
        <>
          <mask id={hole}>
            <rect width={width} height="44" fill="#fff" />
            <ellipse cx="14" cy="30" rx="3.4" ry="2.6" transform="rotate(-50 14 30)" fill="#000" />
          </mask>
          <ellipse cx="14" cy="30" rx="8.2" ry="5" fill="currentColor" mask={`url(#${hole})`} />
        </>
      ) : (
        <>
          {length === 'half' && (
            <mask id={hole}>
              <rect width={width} height="44" fill="#fff" />
              <ellipse cx="10" cy="33" rx="5.4" ry="2.1" transform="rotate(-32 10 33)" fill="#000" />
            </mask>
          )}
          <ellipse
            cx="10"
            cy="33"
            rx="6.8"
            ry="4.6"
            transform="rotate(-22 10 33)"
            fill="currentColor"
            mask={length === 'half' ? `url(#${hole})` : undefined}
          />
          <rect x="15.6" y="4" width="1.5" height="28.5" fill="currentColor" />
          {Array.from({ length: FLAGS[length] }, (_, i) => {
            const y = 4 + i * 5.5
            return (
              <path
                key={i}
                d={`M16.4 ${y} C16.6 ${y + 5} 24.5 ${y + 7.5} 22.8 ${y + 15} C22.4 ${y + 16.4} 21.6 ${y + 16.6} 22 ${y + 15} C23 ${y + 9.5} 18.5 ${y + 7.5} 16.4 ${y + 6.5} Z`}
                fill="currentColor"
              />
            )
          })}
        </>
      )}
      {dotted && <circle cx="24.5" cy="31" r="2.2" fill="currentColor" />}
    </svg>
  )
}
