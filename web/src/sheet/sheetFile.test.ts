import { describe, expect, it } from 'vitest'
import { isSheetFile } from './sheetFile'

describe('isSheetFile', () => {
  it.each(['song.musicxml', 'song.xml', 'song.mxl', 'Song.MusicXML', 'my.song.MXL'])(
    'accepts %s',
    (name) => {
      expect(isSheetFile(name)).toBe(true)
    },
  )

  it.each(['song.pdf', 'photo.jpg', 'song', 'musicxml', 'song.xml.pdf'])(
    'rejects %s',
    (name) => {
      expect(isSheetFile(name)).toBe(false)
    },
  )
})
