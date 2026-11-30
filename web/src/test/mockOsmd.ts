import { vi } from 'vitest'

// A stand-in for OpenSheetMusicDisplay. The real one needs a browser to
// measure and draw, which the test page (jsdom) can't do.
export const osmdMock = {
  // Called with the options each time a drawing is made
  create: vi.fn<(options: unknown) => void>(),
  load: vi.fn<(content: unknown, title?: string) => Promise<object>>(),
  render: vi.fn(),
  destroy: vi.fn(),
  // The layout settings, starting as OSMD's own: paper-like page margins, and the "3"
  // of a triplet hidden after two alike in a row
  rules: { PageTopMargin: 5, PageBottomMargin: 5, TupletNumberLimitConsecutiveRepetitions: true },
  reset() {
    this.rules = { PageTopMargin: 5, PageBottomMargin: 5, TupletNumberLimitConsecutiveRepetitions: true }
    this.create.mockReset()
    this.load.mockReset().mockResolvedValue({})
    this.render.mockReset()
    this.destroy.mockReset()
  },
}

export class FakeOpenSheetMusicDisplay {
  constructor(_container: HTMLElement, options?: unknown) {
    osmdMock.create(options)
  }

  load = osmdMock.load
  // A sheet in 3/4, so tests can tell the real time signature from the default of 4
  Sheet = { SourceMeasures: [{ ActiveTimeSignature: { Numerator: 3, Denominator: 4 } }] }
  render = osmdMock.render
  destroy = osmdMock.destroy
  get EngravingRules() {
    return osmdMock.rules
  }
}
