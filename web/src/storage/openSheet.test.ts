import { describe, expect, it } from 'vitest'
import { clearOpenSheet, loadOpenSheet, saveOpenSheet } from './openSheet'

describe('open sheet storage', () => {
  it('has nothing saved at first', async () => {
    expect(await loadOpenSheet()).toBeNull()
  })

  it('gives back the same file after saving', async () => {
    await saveOpenSheet(new File(['<score-partwise/>'], 'scale.musicxml'))

    const saved = await loadOpenSheet()
    expect(saved?.name).toBe('scale.musicxml')
    expect(await saved?.text()).toBe('<score-partwise/>')
  })

  it('keeps only the latest sheet', async () => {
    await saveOpenSheet(new File(['<a/>'], 'first.musicxml'))
    await saveOpenSheet(new File(['<b/>'], 'second.mxl'))

    expect((await loadOpenSheet())?.name).toBe('second.mxl')
  })

  it('forgets the sheet after clearing', async () => {
    await saveOpenSheet(new File(['<a/>'], 'first.musicxml'))
    await clearOpenSheet()

    expect(await loadOpenSheet()).toBeNull()
  })
})
