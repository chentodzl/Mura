import { describe, expect, it } from 'vitest'
import css from './index.css?raw'

// Reads "--color-name: #rrggbb" values from the theme file
function themeColours(source: string): Record<string, string> {
  const colours: Record<string, string> = {}
  for (const match of source.matchAll(/--(color-[\w-]+):\s*(#[0-9a-f]{6})/gi)) {
    colours[match[1]] = match[2].toLowerCase()
  }
  return colours
}

// WCAG contrast ratio between two hex colours (1 = same, 21 = black on white)
function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const colours = themeColours(css)

describe('contrastRatio', () => {
  it('gives 21 for black on white and 1 for the same colour', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrastRatio('#eb6363', '#eb6363')).toBeCloseTo(1)
  })
})

describe('theme colours', () => {
  it('uses the light red, white and near-black palette', () => {
    expect(colours['color-accent']).toBe('#eb6363')
    expect(colours['color-bg']).toBe('#ffffff')
    expect(colours['color-text']).toBe('#2f2e2e')
  })

  // 4.5 is the WCAG AA minimum for normal-size text
  it.each([
    'color-text',
    'color-text-muted',
    'color-accent-strong',
    'color-correct',
    'color-wrong',
    'color-off',
  ])('%s is readable on the white background', (name) => {
    expect(contrastRatio(colours[name], colours['color-bg'])).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps text readable on the pale red cards', () => {
    expect(
      contrastRatio(colours['color-text'], colours['color-accent-soft']),
    ).toBeGreaterThanOrEqual(4.5)
  })

  // 3 is the WCAG AA minimum for large bold text, which buttons use
  it('keeps button text readable on the light red', () => {
    expect(
      contrastRatio(colours['color-on-accent'], colours['color-accent']),
    ).toBeGreaterThanOrEqual(3)
  })

  it('keeps the wrong-note colour different from the brand red', () => {
    expect(colours['color-wrong']).not.toBe(colours['color-accent'])
  })
})

// The rules written for one selector, e.g. ".review-panel", alone or in a list ("a,\nb {")
function rulesFor(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`\\n(?:[^{}\\n]*,\\s*)*${escaped}\\s*(?:,[^{}]*)?\\{`).exec(css)
  return match ? css.slice(match.index, css.indexOf('}', match.index)) : ''
}

describe('review panel', () => {
  it('floats as a bubble just above the bottom, not stuck to the edge', () => {
    const rules = rulesFor('.review-panel')
    expect(rules).toContain('position: sticky')
    expect(rules).toContain('bottom: 1rem') // a gap below
    expect(rules).toContain('width: min(72rem, 100% - 2rem)') // a gap on both sides
    expect(rules).toContain('border-radius: 20px')
    expect(rules).toContain('box-shadow')
    expect(rules).not.toContain('border-top')
  })
})

describe.each(['.review-panel .button', '.scan-card .button'])('buttons in a panel or card (%s)', (selector) => {
  const rules = rulesFor(selector)

  it('are smaller than the big buttons, about the height of the level choices', () => {
    expect(rules).toContain('padding: 0.45rem 1.1rem')
    expect(rules).toContain('min-height: 2.75rem') // 44 px: comfortable for a finger
  })

  it('use normal-size text like the level choices, in the same light red', () => {
    expect(rules).toContain('font-size: 1rem')
    expect(rules).not.toContain('background') // the light red of every button
  })
})
