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

// For example "Hw1 Scales, 26 Nov 3.30 pm.wav": the sheet, then when it was played
export function takeFileName(sheetName: string, playedAt: Date): string {
  // Without the sheet file's own ending (.mxl), and without characters some
  // devices don't allow in file names
  const sheet = sheetName.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-').trim() || 'Murora'
  const hours = playedAt.getHours()
  const minutes = String(playedAt.getMinutes()).padStart(2, '0')
  const time = `${hours % 12 || 12}.${minutes} ${hours < 12 ? 'am' : 'pm'}`
  return `${sheet}, ${playedAt.getDate()} ${MONTHS[playedAt.getMonth()]} ${time}.wav`
}

// "0:42", "3:05"
export function formatDuration(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
