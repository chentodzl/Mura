import { describe, expect, it } from 'vitest'
import { changeSettings, getSettings, loadSettings } from './settings'

describe('settings', () => {
  it('shows the note by default', () => {
    expect(getSettings().showNote).toBe(true)
  })

  it('remembers a change between visits', () => {
    changeSettings({ showNote: false })
    expect(getSettings().showNote).toBe(false)
    expect(JSON.parse(localStorage.getItem('murora.settings')!)).toEqual({ showNote: false })
  })

  it('reads what was saved last visit', () => {
    localStorage.setItem('murora.settings', JSON.stringify({ showNote: false }))
    expect(loadSettings().showNote).toBe(false)
  })

  it('goes back to the defaults if the saved settings are broken', () => {
    localStorage.setItem('murora.settings', '{not json')
    expect(loadSettings()).toEqual({ showNote: true })
    localStorage.setItem('murora.settings', JSON.stringify({ showNote: 'yes' }))
    expect(loadSettings()).toEqual({ showNote: true })
  })
})
