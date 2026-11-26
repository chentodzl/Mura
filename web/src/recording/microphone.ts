// Asking the browser for the microphone

// Why the microphone couldn't be used, so the screen can say what to do
export type MicProblem =
  | 'blocked' // the player (or a setting) said no
  | 'no-mic' // there's no microphone
  | 'unsupported' // this browser can't, often because the link isn't https
  | 'failed' // something else, for example another app is using it

export type MicResult = { stream: MediaStream } | { problem: MicProblem }

// The browser's sound cleanup is made for voice calls. It squashes loud notes,
// removes steady tones as "noise" and cancels sounds it thinks are echoes, which
// would change a sax's sound and pitch. Murora wants the sound as it is.
export const MIC_SETTINGS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
}

// The first time, the browser shows its own "Allow microphone?" box
export async function openMicrophone(
  media: Pick<MediaDevices, 'getUserMedia'> | undefined = navigator.mediaDevices,
): Promise<MicResult> {
  // Browsers only offer the microphone on https links (and localhost)
  if (!media?.getUserMedia) return { problem: 'unsupported' }
  try {
    return { stream: await media.getUserMedia({ audio: MIC_SETTINGS }) }
  } catch (error) {
    return { problem: problemFor(error) }
  }
}

function problemFor(error: unknown): MicProblem {
  // Browsers throw a DOMException, which isn't always an Error, so read its name directly
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-mic'
  return 'failed'
}

// Whether Murora has already explained why it needs the microphone. After the
// first time, Start goes straight to the browser, which may not ask again.
const EXPLAINED_KEY = 'murora.micExplained'

export function micExplained(): boolean {
  try {
    return localStorage.getItem(EXPLAINED_KEY) === 'yes'
  } catch {
    return false // storage can be off in private browsing
  }
}

export function rememberMicExplained(): void {
  try {
    localStorage.setItem(EXPLAINED_KEY, 'yes')
  } catch {
    // Not remembered: the explanation shows again next time, which is harmless
  }
}
