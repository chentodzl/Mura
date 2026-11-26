import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { HeardNote } from '../pitch/notes'
import { MicDisplay } from './MicDisplay'

function showHeard(note: HeardNote | null) {
  return render(<MicDisplay state="listening" level={() => 0.5} note={() => note} />)
}

function needle() {
  return document.querySelector<HTMLElement>('.tuning-needle')!
}

describe('MicDisplay', () => {
  it('says the mic is opening, or off', () => {
    const { rerender } = render(<MicDisplay state="opening" />)
    expect(screen.getByText('Opening mic…')).toBeInTheDocument()
    rerender(<MicDisplay state="off" />)
    expect(screen.getByText('Mic off')).toBeInTheDocument()
  })

  it('shows the note and says it is in tune, in green', async () => {
    showHeard({ name: 'G', cents: 4 })
    await screen.findByText('G')
    expect(screen.getByText('In tune')).toBeInTheDocument()
    expect(document.querySelector('.note-meter')).toHaveClass('is-in-tune')
    expect(needle().style.left).toBe('54%')
  })

  it('says how sharp, in orange', async () => {
    showHeard({ name: 'B♭', cents: 22 })
    await screen.findByText('22¢ sharp')
    expect(document.querySelector('.note-meter')).toHaveClass('is-off')
    expect(needle().style.left).toBe('72%')
  })

  it('says how flat', async () => {
    showHeard({ name: 'C♯', cents: -31 })
    await screen.findByText('31¢ flat')
    expect(needle().style.left).toBe('19%')
  })

  it('shows the loudness bars between notes', async () => {
    showHeard(null)
    await waitFor(() => expect(document.querySelectorAll('.mic-level span.on')).toHaveLength(3))
    expect(document.querySelector('.note-meter')).not.toBeInTheDocument()
  })

  it('shows only the bars when the note is switched off', async () => {
    render(<MicDisplay state="listening" level={() => 1} />)
    await waitFor(() => expect(document.querySelectorAll('.mic-level span.on')).toHaveLength(5))
    expect(document.querySelector('.note-meter')).not.toBeInTheDocument()
  })
})
