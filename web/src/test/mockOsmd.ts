import { vi } from 'vitest'

// A stand-in for OpenSheetMusicDisplay. The real one needs a browser to
// measure and draw, which the test page (jsdom) can't do.
export const osmdMock = {
  load: vi.fn<(content: unknown, title?: string) => Promise<object>>(),
  render: vi.fn(),
  destroy: vi.fn(),
  reset() {
    this.load.mockReset().mockResolvedValue({})
    this.render.mockReset()
    this.destroy.mockReset()
  },
}

export class FakeOpenSheetMusicDisplay {
  load = osmdMock.load
  render = osmdMock.render
  destroy = osmdMock.destroy
}
