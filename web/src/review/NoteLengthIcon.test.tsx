import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NoteLengthIcon, RestLengthIcon } from './NoteLengthIcon'

const draw = (props: Parameters<typeof NoteLengthIcon>[0]) => render(<NoteLengthIcon {...props} />).container

describe('NoteLengthIcon', () => {
  it('gives shorter notes more flags', () => {
    expect(draw({ length: '32nd' }).querySelectorAll('path')).toHaveLength(3)
    expect(draw({ length: '16th' }).querySelectorAll('path')).toHaveLength(2)
    expect(draw({ length: 'eighth' }).querySelectorAll('path')).toHaveLength(1)
    expect(draw({ length: 'quarter' }).querySelectorAll('path')).toHaveLength(0)
  })

  it('draws half and whole notes open, and the whole note without a stem', () => {
    expect(draw({ length: 'half' }).querySelector('mask')).not.toBeNull()
    const whole = draw({ length: 'whole' })
    expect(whole.querySelector('mask')).not.toBeNull()
    expect(whole.querySelector('rect:not(mask rect)')).toBeNull()
  })

  it('adds a dot', () => {
    expect(draw({ length: 'quarter', dotted: true }).querySelector('circle')).not.toBeNull()
    expect(draw({ length: 'quarter' }).querySelector('circle')).toBeNull()
  })
})

describe('RestLengthIcon', () => {
  const rest = (props: Parameters<typeof RestLengthIcon>[0]) => render(<RestLengthIcon {...props} />).container

  it('gives shorter rests more hooks', () => {
    expect(rest({ length: '32nd' }).querySelectorAll('circle')).toHaveLength(3)
    expect(rest({ length: '16th' }).querySelectorAll('circle')).toHaveLength(2)
    expect(rest({ length: 'eighth' }).querySelectorAll('circle')).toHaveLength(1)
  })

  it('hangs the whole rest below a line and sits the half rest on one', () => {
    const [wholeLine, wholeBlock] = Array.from(rest({ length: 'whole' }).querySelectorAll('rect'))
    expect(Number(wholeBlock.getAttribute('y'))).toBeGreaterThan(Number(wholeLine.getAttribute('y')))
    const [halfLine, halfBlock] = Array.from(rest({ length: 'half' }).querySelectorAll('rect'))
    expect(Number(halfBlock.getAttribute('y'))).toBeLessThan(Number(halfLine.getAttribute('y')))
  })

  it('draws the quarter rest as one squiggle, and adds a dot', () => {
    expect(rest({ length: 'quarter' }).querySelectorAll('path')).toHaveLength(1)
    expect(rest({ length: 'quarter', dotted: true }).querySelectorAll('circle')).toHaveLength(1)
  })
})
