// The parts of a loaded OpenSheetMusicDisplay this reads, so tests can pass a plain object
type SheetLike = {
  Sheet?: {
    SourceMeasures?: { ActiveTimeSignature?: { Numerator: number } | null }[]
  }
}

export const DEFAULT_BEATS_PER_BAR = 4

// How many beats are in a bar, from the first bar's time signature (the top
// number: 4/4 → 4, 3/4 → 3, 6/8 → 6). Falls back to 4 if the sheet has none.
export function beatsPerBar(osmd: SheetLike): number {
  const beats = osmd.Sheet?.SourceMeasures?.[0]?.ActiveTimeSignature?.Numerator
  return beats !== undefined && Number.isInteger(beats) && beats > 0 && beats <= 32
    ? beats
    : DEFAULT_BEATS_PER_BAR
}
