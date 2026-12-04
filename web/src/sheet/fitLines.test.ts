import { afterEach, describe, expect, it, vi } from 'vitest'
import { FIT_STEPS, linesSplit, renderFitted, watchWidth, type FittingOsmd } from './fitLines'

type Rules = { VoiceSpacingMultiplierVexflow?: number; VoiceSpacingAddendVexflow?: number }

// A stand-in for OSMD on a 100-wide screen. Each original line is a list of bar widths
// at OSMD's own spacing; tighter spacing and a smaller zoom make them narrower, and a
// line that's still too wide pushes its last bars onto a new line, like OSMD does.
function fakeOsmd(lines: number[][], { breaks = true } = {}) {
  const sources = lines.flat().map((_, index) => ({ measureListIndex: index, printNewSystemXml: false }))
  let index = 0
  for (const line of lines) {
    sources[index].printNewSystemXml = breaks && index > 0
    index += line.length
  }
  const osmd = {
    EngravingRules: {} as Rules,
    Zoom: 1,
    Sheet: { SourceMeasures: sources },
    GraphicSheet: { MusicPages: [{ MusicSystems: [] as { GraphicalMeasures: { parentSourceMeasure: (typeof sources)[number] }[][] }[] }] },
    renders: [] as { spacing?: number; zoom: number }[],
    render() {
      const spacing = this.EngravingRules.VoiceSpacingMultiplierVexflow ?? 0.85
      this.renders.push({ spacing, zoom: this.Zoom })
      const systems: number[][] = []
      let bar = 0
      for (const line of lines) {
        let current: number[] = []
        let width = 0
        for (const natural of line) {
          const drawn = (natural * spacing * this.Zoom) / 0.85
          if (current.length && width + drawn > 100) {
            systems.push(current)
            current = []
            width = 0
          }
          current.push(bar++)
          width += drawn
        }
        systems.push(current)
      }
      this.GraphicSheet.MusicPages[0].MusicSystems = systems.map((bars) => ({
        GraphicalMeasures: [[{ parentSourceMeasure: sources[bars[0]] }]],
      }))
    },
  }
  return osmd satisfies FittingOsmd
}

describe('renderFitted', () => {
  it('draws once, with OSMD’s own spacing, when every line fits', () => {
    const osmd = fakeOsmd([[30, 30, 30], [40, 40]])
    expect(renderFitted(osmd)).toBe(0)
    expect(osmd.renders).toEqual([{ spacing: 0.85, zoom: 1 }])
    expect(linesSplit(osmd)).toBe(false)
  })

  it('packs the notes closer, keeping their size, until a crowded line fits (bars 14–20)', () => {
    // Seven bars that need 119 at OSMD's spacing: bar 20 would sit alone on a line
    const osmd = fakeOsmd([[17, 17, 17, 17, 17, 17, 17], [50, 40]])
    const step = renderFitted(osmd)

    expect(FIT_STEPS[step]).toEqual({ spacing: 0.7, addend: 2.5, zoom: 1 }) // the roomiest that fits
    expect(osmd.Zoom).toBe(1)
    expect(osmd.EngravingRules).toEqual({ VoiceSpacingMultiplierVexflow: 0.7, VoiceSpacingAddendVexflow: 2.5 })
    expect(linesSplit(osmd)).toBe(false)
    expect(osmd.renders.length).toBeLessThanOrEqual(5) // a few tries, not every step
  })

  it('draws the music smaller only once the notes are as close as they go', () => {
    // Needs 0.4 spacing and 90% size: 220 × 0.4/0.85 ≈ 104, and × 0.9 ≈ 93
    const osmd = fakeOsmd([[55, 55, 55, 55], [30]])
    expect(FIT_STEPS[renderFitted(osmd)]).toEqual({ spacing: 0.4, addend: 1, zoom: 0.9 })
    expect(linesSplit(osmd)).toBe(false)
  })

  it('uses the tightest step when even that can’t fit a line, wrapping as little as it can', () => {
    const osmd = fakeOsmd([[90, 90, 90, 90, 90], [30]])
    expect(renderFitted(osmd)).toBe(FIT_STEPS.length - 1)
    expect(osmd.Zoom).toBe(0.7)
  })

  it('starts from an earlier step after an edit, so the music doesn’t change size', () => {
    const osmd = fakeOsmd([[17, 17, 17, 17, 17, 17, 17], [30]])
    renderFitted(osmd, 3)
    expect(osmd.renders).toEqual([{ spacing: 0.5, zoom: 1 }])
  })

  it('leaves a file without line breaks to OSMD, which fills each line itself', () => {
    const osmd = fakeOsmd([[60, 60, 60, 60]], { breaks: false })
    expect(renderFitted(osmd, 3)).toBe(0)
    expect(osmd.renders).toEqual([{ spacing: 0.85, zoom: 1 }])
  })
})

describe('watchWidth', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function element(width: number) {
    const div = document.createElement('div')
    Object.defineProperty(div, 'clientWidth', { get: () => width, configurable: true })
    return { div, resize: (to: number) => Object.defineProperty(div, 'clientWidth', { get: () => to }) }
  }

  it('calls back once the width settles after a resize', () => {
    vi.useFakeTimers()
    const { div, resize } = element(800)
    const onChange = vi.fn()
    const stop = watchWidth(div, onChange)

    resize(600)
    window.dispatchEvent(new Event('resize'))
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(200)
    expect(onChange).toHaveBeenCalledTimes(1)

    stop()
    resize(700)
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(200)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('ignores a resize that keeps the width, or hides the element', () => {
    vi.useFakeTimers()
    const { div, resize } = element(800)
    const onChange = vi.fn()
    watchWidth(div, onChange)

    window.dispatchEvent(new Event('resize')) // only the height changed
    vi.advanceTimersByTime(200)
    resize(0)
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(200)
    expect(onChange).not.toHaveBeenCalled()
  })
})
