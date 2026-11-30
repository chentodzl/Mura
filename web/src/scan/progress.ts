// How long reading takes, for the progress bar and "About … left".

export const SECONDS_PER_PAGE = 20

/** "About 1 min left" / "About 15 s left" */
export function timeLeftText(seconds: number): string {
  if (seconds >= 60) return `About ${Math.round(seconds / 60)} min left`
  return `About ${Math.max(5, Math.ceil(seconds / 5) * 5)} s left`
}
