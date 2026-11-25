import { describe, expect, it } from 'vitest'
import { sheetFileKind } from './sheetFile'

describe('sheetFileKind', () => {
  it.each(['song.musicxml', 'song.xml', 'song.mxl', 'Song.MusicXML', 'my.song.MXL'])(
    'treats %s as MusicXML',
    (name) => {
      expect(sheetFileKind(name)).toBe('musicxml')
    },
  )

  it.each(['song.pdf', 'page.jpg', 'page.JPEG', 'page.png', 'IMG_0001.HEIC', 'page.heif'])(
    'treats %s as a PDF or photo to scan',
    (name) => {
      expect(sheetFileKind(name)).toBe('scan')
    },
  )

  it.each(['song.docx', 'song', 'musicxml', 'song.xml.zip', 'notes.txt'])(
    'does not recognise %s',
    (name) => {
      expect(sheetFileKind(name)).toBe('unknown')
    },
  )
})
