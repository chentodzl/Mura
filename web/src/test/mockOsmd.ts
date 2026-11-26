import { vi } from 'vitest'

// A stand-in for OpenSheetMusicDisplay. The real one needs a browser to
// measure and draw, which the test page (jsdom) can't do.
export const osmdMock = {
  // Called with the options each time a drawing is made
  create: vi.fn<(options: unknown) => void>(),
  load: vi.fn<(content: unknown, title?: string) => Promise<object>>(),
  render: vi.fn(),
  destroy: vi.fn(),
  // The layout settings, with OSMD's paper-like page margins as the starting values
  rules: { PageTopMargin: 5, PageBottomMargin: 5 },
  // The title written in the sheet file
  title: 'Scales\nin  B♭',
  reset() {
    this.title = 'Scales\nin  B♭'
    this.rules = { PageTopMargin: 5, PageBottomMargin: 5 }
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
  Sheet = {
    SourceMeasures: [{ ActiveTimeSignature: { Numerator: 3, Denominator: 4 } }],
    TitleString: osmdMock.title,
  }
  render = osmdMock.render
  destroy = osmdMock.destroy
  get EngravingRules() {
    return osmdMock.rules
  }
}
