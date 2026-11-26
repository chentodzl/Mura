import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { TempoControl } from './TempoControl'
import { clampTempo } from './tempo'

// Holds the tempo like the practice bar does
function Harness({ disabled = false }: { disabled?: boolean }) {
  const [tempo, setTempo] = useState(90)
  return (
    <>
      <TempoControl tempo={tempo} onChange={(bpm) => setTempo(clampTempo(bpm))} disabled={disabled} />
      <button type="button">Start</button>
      <p>Outside</p>
    </>
  )
}

function tempoNumber(bpm = 90) {
  return screen.getByRole('button', { name: `Tempo ${bpm} BPM` })
}

function tempoBox() {
  return screen.getByRole('textbox', { name: 'Beats per minute' })
}

function panel() {
  return screen.queryByRole('dialog', { name: 'Set the tempo' })
}

// Sends an event that happened at a set time (milliseconds), like a real tap
function sendAt(target: EventTarget, event: Event, time: number) {
  Object.defineProperty(event, 'timeStamp', { value: time })
  act(() => {
    target.dispatchEvent(event)
  })
  return event
}

function tapPadAt(time: number) {
  sendAt(screen.getByRole('button', { name: /tap to the beat/i }), new Event('pointerdown', { bubbles: true }), time)
}

function spaceAt(time: number, target: EventTarget = document.body, repeat = false) {
  return sendAt(
    target,
    new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true, repeat }),
    time,
  )
}

describe('TempoControl', () => {
  it('shows the tempo with − and + beside it, and the panel closed', () => {
    render(<Harness />)
    expect(tempoNumber(90)).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: 'Slower' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Faster' })).toBeInTheDocument()
    expect(panel()).not.toBeInTheDocument()
  })

  it('opens the panel from the tempo number and closes it with Done', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tempoNumber())
    expect(panel()).toBeInTheDocument()
    expect(tempoNumber()).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(panel()).not.toBeInTheDocument()
  })

  it('closes the panel on a tap outside it, or Escape', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tempoNumber())
    await user.click(screen.getByText('Outside'))
    expect(panel()).not.toBeInTheDocument()

    await user.click(tempoNumber())
    await user.keyboard('{Escape}')
    expect(panel()).not.toBeInTheDocument()
  })

  it('takes a typed tempo when Enter is pressed', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tempoNumber())

    await user.clear(tempoBox())
    await user.type(tempoBox(), '132{Enter}')
    expect(tempoNumber(132)).toBeInTheDocument()
    expect(tempoBox()).toHaveValue('132')
    expect(tempoBox()).not.toHaveFocus()
  })

  it('goes back to the last tempo if the box is left empty or not a number', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tempoNumber())

    await user.clear(tempoBox())
    await user.tab()
    expect(tempoBox()).toHaveValue('90')

    await user.clear(tempoBox())
    await user.type(tempoBox(), 'fast{Enter}')
    expect(tempoBox()).toHaveValue('90')
    expect(tempoNumber(90)).toBeInTheDocument()
  })

  it('sets the tempo from taps on the pad', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tempoNumber())
    expect(screen.getByText('Tap 2 or more times')).toBeInTheDocument()

    tapPadAt(1000)
    expect(screen.getByText('Keep tapping…')).toBeInTheDocument()
    tapPadAt(1500)
    tapPadAt(2000)
    expect(tempoNumber(120)).toBeInTheDocument()
    expect(tempoBox()).toHaveValue('120')
    expect(screen.getByText('From your last 3 taps')).toBeInTheDocument()
  })

  it('taps the tempo with the space bar, even with the panel closed', () => {
    render(<Harness />)
    spaceAt(1000)
    spaceAt(2000)
    expect(tempoNumber(60)).toBeInTheDocument()
    expect(panel()).not.toBeInTheDocument()
  })

  it("stops space scrolling the page or pressing the last button clicked", () => {
    render(<Harness />)
    const start = screen.getByRole('button', { name: 'Start' })
    start.focus()
    const event = spaceAt(1000, start)
    expect(event.defaultPrevented).toBe(true)
  })

  it('counts a held-down space bar as one tap', () => {
    render(<Harness />)
    spaceAt(1000)
    spaceAt(1100, document.body, true) // the key repeating while held
    spaceAt(1200, document.body, true)
    spaceAt(2000)
    expect(tempoNumber(60)).toBeInTheDocument()
  })

  it('lets space type a space in the tempo box', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(tempoNumber())
    const event = spaceAt(1000, tempoBox())
    expect(event.defaultPrevented).toBe(false)
  })

  it('ignores space and locks everything while the metronome runs', () => {
    const { rerender } = render(<Harness />)
    rerender(<Harness disabled />)
    const stop = screen.getByRole('button', { name: 'Start' })
    stop.focus()
    // Space must not press the focused button either: that would be Stop mid-practice
    expect(spaceAt(1000, stop).defaultPrevented).toBe(true)
    spaceAt(1500)
    expect(tempoNumber(90)).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Slower' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Faster' })).toBeDisabled()
  })

  it('closes the panel when the metronome starts', async () => {
    const user = userEvent.setup()
    function Toggle() {
      const [running, setRunning] = useState(false)
      return (
        <>
          <TempoControl tempo={90} onChange={() => {}} disabled={running} />
          <button type="button" onClick={() => setRunning(true)}>
            Run
          </button>
        </>
      )
    }
    render(<Toggle />)
    await user.click(tempoNumber())
    expect(panel()).toBeInTheDocument()
    act(() => screen.getByRole('button', { name: 'Run' }).click())
    expect(panel()).not.toBeInTheDocument()
  })
})
