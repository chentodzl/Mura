import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MicDialog, type MicDialogKind } from './MicDialog'

const KINDS: MicDialogKind[] = ['explain', 'blocked', 'no-mic', 'unsupported', 'failed']

function show(kind: MicDialogKind) {
  return render(
    <MicDialog kind={kind} onUseMic={vi.fn()} onMetronomeOnly={vi.fn()} onClose={vi.fn()} />,
  )
}

describe('MicDialog', () => {
  it.each(KINDS)('keeps the %s message short: one or two sentences', (kind) => {
    show(kind)
    const body = document.querySelector('.mic-dialog p')!.textContent!
    expect(body.length).toBeLessThanOrEqual(70)
    expect(body.split('. ').length).toBeLessThanOrEqual(2)
  })

  it.each(KINDS)('gives the %s card two buttons with the same text size', (kind) => {
    show(kind)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    for (const button of buttons) expect(button).toHaveClass('mic-button')
    expect(buttons.filter((button) => button.classList.contains('is-main'))).toHaveLength(1)
  })

  it('says the playing stays on this device (it can now be saved, by the player)', () => {
    show('explain')
    expect(screen.getByText('Your playing stays on this device.')).toBeInTheDocument()
  })

  it('tells a blocked player where to allow the mic, without app-specific steps', () => {
    show('blocked')
    expect(screen.getByText('Allow the microphone for this site in your browser’s settings.')).toBeInTheDocument()
  })
})
