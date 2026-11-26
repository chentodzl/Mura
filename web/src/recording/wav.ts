// Turning a take into a WAV file: the simplest sound file, which every device
// and app can open. 16-bit, like a CD, so a minute is about 5.5 MB.

const HEADER_BYTES = 44
const BYTES_PER_SAMPLE = 2 // 16-bit

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const dataBytes = samples.length * BYTES_PER_SAMPLE
  const view = new DataView(new ArrayBuffer(HEADER_BYTES + dataBytes))
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i))
  }

  // The standard WAV header: what kind of file it is and how to play it
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true) // size of this part
  view.setUint16(20, 1, true) // plain sound samples, not compressed
  view.setUint16(22, 1, true) // one channel (mono)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * BYTES_PER_SAMPLE, true) // bytes per second
  view.setUint16(32, BYTES_PER_SAMPLE, true) // bytes per moment
  view.setUint16(34, 16, true) // bits per sample
  text(36, 'data')
  view.setUint32(40, dataBytes, true)

  // The sound itself. Anything past full volume is held at full volume.
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]))
    // Rounded the same way up and down, so loud and quiet sides stay balanced
    const value = Math.sign(sample) * Math.round(Math.abs(sample) * 0x7fff)
    view.setInt16(HEADER_BYTES + i * BYTES_PER_SAMPLE, value, true)
  }
  return new Blob([view.buffer], { type: 'audio/wav' })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// The imported file's name without its ending: "Hw1 Scales.mxl" → "Hw1 Scales"
export function sheetNameOf(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '')
}

// For example "Hw1 Scales, Nov 26 15.30.wav": the sheet's name (the imported
// file's, without its ending), then when it was played. The time uses a dot, not
// a colon: Mac and Windows don't allow colons in file names.
export function takeFileName(sheetName: string, playedAt: Date): string {
  // Without characters some devices don't allow in file names
  const sheet = sheetName.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim() || 'Murora'
  const hours = String(playedAt.getHours()).padStart(2, '0')
  const minutes = String(playedAt.getMinutes()).padStart(2, '0')
  return `${sheet}, ${MONTHS[playedAt.getMonth()]} ${playedAt.getDate()} ${hours}.${minutes}.wav`
}

// "0:42", "3:05"
export function formatDuration(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
