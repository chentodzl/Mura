import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { readScoreText } from './scoreText'

const MUSIC = '<?xml version="1.0"?><score-partwise><part id="P1"/></score-partwise>'

const container = (path: string) =>
  `<?xml version="1.0"?><container><rootfiles><rootfile full-path="${path}"/></rootfiles></container>`

async function mxl(files: Record<string, string>) {
  const zip = new JSZip()
  for (const [name, text] of Object.entries(files)) zip.file(name, text)
  return new Blob([await zip.generateAsync({ type: 'arraybuffer' })])
}

describe('readScoreText', () => {
  it('reads a plain MusicXML file as it is', async () => {
    expect(await readScoreText(new Blob([MUSIC]))).toBe(MUSIC)
  })

  it('unzips a .mxl file, finding the music through its container', async () => {
    const file = await mxl({
      'META-INF/container.xml': container('music/score.xml'),
      'other.xml': '<not-this/>',
      'music/score.xml': MUSIC,
    })
    expect(await readScoreText(file)).toBe(MUSIC)
  })

  it('falls back to the first MusicXML inside when there’s no container', async () => {
    expect(await readScoreText(await mxl({ 'score.musicxml': MUSIC }))).toBe(MUSIC)
  })

  it('says so when a .mxl file has no music inside', async () => {
    await expect(readScoreText(await mxl({ 'readme.txt': 'hi' }))).rejects.toThrow('No music found')
  })
})
