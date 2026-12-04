// Keeps each line of the sheet the way the original prints it. OSMD spaces notes
// more widely than most printed pages, so a crowded line from the original can be
// too wide for the screen: OSMD then pushes its last bars onto a line of their own.
// When that happens, Murora first packs the notes closer (same size, less space
// between them), and only if that's not enough draws the music a little smaller.

export type FitStep = { spacing: number; addend: number; zoom: number }

// From roomiest to tightest. OSMD's own spacing first; 0.4 is as close as notes go
// and still look like a printed page; 70% is as small as notes stay easy to tap.
export const FIT_STEPS: FitStep[] = [
  { spacing: 0.85, addend: 3, zoom: 1 },
  { spacing: 0.7, addend: 2.5, zoom: 1 },
  { spacing: 0.6, addend: 2, zoom: 1 },
  { spacing: 0.5, addend: 1.5, zoom: 1 },
  { spacing: 0.4, addend: 1, zoom: 1 },
  { spacing: 0.4, addend: 1, zoom: 0.9 },
  { spacing: 0.4, addend: 1, zoom: 0.8 },
  { spacing: 0.4, addend: 1, zoom: 0.7 },
]

type Measure = { measureListIndex: number; printNewSystemXml?: boolean; printNewPageXml?: boolean }

// The parts of OSMD this needs
export type FittingOsmd = {
  EngravingRules: object
  Zoom: number
  Sheet?: { SourceMeasures?: Measure[] }
  GraphicSheet?: { MusicPages: { MusicSystems: { GraphicalMeasures: { parentSourceMeasure: Measure }[][] }[] }[] }
  render(): void
}

const startsLine = (measure: Measure) => Boolean(measure.printNewSystemXml || measure.printNewPageXml)

/** Whether the original says where its lines start (MuseScore files and scans do). */
function hasLineBreaks(osmd: FittingOsmd): boolean {
  return (osmd.Sheet?.SourceMeasures ?? []).some(startsLine)
}

/** Whether OSMD started a line where the original doesn't, because a line didn't fit. */
export function linesSplit(osmd: FittingOsmd): boolean {
  for (const page of osmd.GraphicSheet?.MusicPages ?? []) {
    for (const system of page.MusicSystems) {
      const first = system.GraphicalMeasures[0]?.[0]?.parentSourceMeasure
      if (first && first.measureListIndex > 0 && !startsLine(first)) return true
    }
  }
  return false
}

function drawAt(osmd: FittingOsmd, step: FitStep) {
  Object.assign(osmd.EngravingRules, {
    VoiceSpacingMultiplierVexflow: step.spacing,
    VoiceSpacingAddendVexflow: step.addend,
  })
  osmd.Zoom = step.zoom
  osmd.render()
}

/**
 * Draws the music with the roomiest step whose lines all match the original, trying
 * from step `from` (after an edit, the step used before, so it usually draws once).
 * Returns the step used. If even the tightest step splits a line, that one is used.
 */
export function renderFitted(osmd: FittingOsmd, from = 0): number {
  if (!hasLineBreaks(osmd)) {
    drawAt(osmd, FIT_STEPS[0]) // nothing to match: OSMD fills each line itself
    return 0
  }
  drawAt(osmd, FIT_STEPS[from])
  if (!linesSplit(osmd)) return from

  // Find the roomiest step that fits, halving the range each time (a few draws)
  let low = from + 1
  let high = FIT_STEPS.length - 1
  let drawn = from
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    drawAt(osmd, FIT_STEPS[middle])
    drawn = middle
    if (linesSplit(osmd)) low = middle + 1
    else high = middle
  }
  if (drawn !== low) drawAt(osmd, FIT_STEPS[low])
  return low
}

/**
 * Calls back when the element's width changes (the window is resized or the device
 * turned), a moment after the change settles. Widths of 0 (hidden) are ignored.
 * Returns a function that stops watching.
 */
export function watchWidth(element: HTMLElement, onChange: () => void, wait = 150): () => void {
  let width = element.clientWidth
  let timer: ReturnType<typeof setTimeout> | undefined
  const check = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      const now = element.clientWidth
      if (now === 0 || now === width) return
      width = now
      onChange()
    }, wait)
  }
  window.addEventListener('resize', check)
  return () => {
    clearTimeout(timer)
    window.removeEventListener('resize', check)
  }
}
