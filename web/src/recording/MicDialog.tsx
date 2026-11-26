import { useEffect, useRef } from 'react'
import type { MicProblem } from './microphone'

export type MicDialogKind = 'explain' | MicProblem

const TEXT: Record<MicDialogKind, { title: string; body: string }> = {
  explain: {
    title: 'Murora needs to hear you play',
    body: 'Your playing stays on this device and isn’t saved. Murora uses it to check your notes and timing.',
  },
  blocked: {
    title: 'The microphone is off for Murora',
    body: 'To turn it on, allow the microphone in your browser’s settings for this site. In Safari on iPad or iPhone, tap aA in the address bar, then Website Settings.',
  },
  'no-mic': {
    title: 'No microphone found',
    body: 'Plug one in or check your device’s sound settings, then press Start again.',
  },
  unsupported: {
    title: 'The microphone isn’t available here',
    body: 'This browser only shares the microphone on a secure (https) link.',
  },
  failed: {
    title: 'The microphone didn’t start',
    body: 'Another app may be using it. Close that app, then press Start again.',
  },
}

type Props = {
  kind: MicDialogKind
  onUseMic: () => void // explain only: go ahead and ask the browser
  onMetronomeOnly: () => void // problems only: practise without listening
  onClose: () => void
}

// Explains why Murora wants the microphone before the browser asks. If the
// browser's box comes out of nowhere, people often tap Block, and on an iPad
// that's hard to undo. Also says what to do when the microphone can't be used.
export function MicDialog({ kind, onUseMic, onMetronomeOnly, onClose }: Props) {
  const primary = useRef<HTMLButtonElement>(null)
  const { title, body } = TEXT[kind]
  const explaining = kind === 'explain'

  useEffect(() => {
    primary.current?.focus()
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return (
    <>
      <div className="mic-backdrop" onClick={onClose} />
      <div className="mic-dialog" role="dialog" aria-modal="true" aria-labelledby="mic-dialog-title">
        <h2 id="mic-dialog-title">{title}</h2>
        <p>{body}</p>
        <div className="mic-dialog-buttons">
          {explaining ? (
            <>
              <button type="button" className="button-link" onClick={onClose}>
                Not now
              </button>
              <button type="button" className="button" ref={primary} onClick={onUseMic}>
                Use microphone
              </button>
            </>
          ) : (
            <>
              <button type="button" className="button-link" onClick={onMetronomeOnly}>
                Metronome only
              </button>
              <button type="button" className="button" ref={primary} onClick={onClose}>
                Got it
              </button>
            </>
          )}
        </div>
      </div>
    </>
  )
}
