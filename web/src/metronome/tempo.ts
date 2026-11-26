// Tempo limits, in beats per minute (BPM). Most metronomes cover about this range.
export const MIN_TEMPO = 30
export const MAX_TEMPO = 240
export const DEFAULT_TEMPO = 90

// Keeps a tempo a whole number inside the range, so the metronome never gets
// a tempo it can't play (0 BPM would never click, 10,000 BPM would be a buzz).
export function clampTempo(bpm: number): number {
  if (!Number.isFinite(bpm)) return DEFAULT_TEMPO
  return Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, Math.round(bpm)))
}

export function secondsPerBeat(bpm: number): number {
  return 60 / bpm
}
