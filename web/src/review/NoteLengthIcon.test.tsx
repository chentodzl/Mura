import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NoteLengthIcon } from './NoteLengthIcon'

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
