import { vi } from 'vitest'

// A stand-in for OpenSheetMusicDisplay. The real one needs a browser to
// measure and draw, which the test page (jsdom) can't do.
export const osmdMock = {
  // Called with the options each time a drawing is made
  create: vi.fn<(options: unknown) => void>(),
  load: vi.fn<(content: unknown, title?: string) => Promise<object>>(),
  render: vi.fn(),
  destroy: vi.fn(),
  reset() {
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
  render = osmdMock.render
  destroy = osmdMock.destroy
}
