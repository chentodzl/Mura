import { describe, expect, it } from 'vitest'
import { changeSettings, getSettings, loadSettings } from './settings'

describe('settings', () => {
  it('starts on alto saxophone', () => {
    expect(getSettings().instrument).toBe('alto')
  })

  it('remembers the chosen saxophone, ignoring one it doesn’t know', () => {
    changeSettings({ instrument: 'tenor' })
    expect(loadSettings().instrument).toBe('tenor')
    localStorage.setItem('mura.settings', JSON.stringify({ instrument: 'bassoon' }))
    expect(loadSettings().instrument).toBe('alto')
  })

  it('shows the note by default', () => {
    expect(getSettings().showNote).toBe(true)
  })

  it('remembers a change between visits', () => {
    changeSettings({ showNote: false })
    expect(getSettings().showNote).toBe(false)
    expect(JSON.parse(localStorage.getItem('mura.settings')!)).toEqual({ instrument: 'alto', showNote: false })
  })

  it('reads what was saved last visit', () => {
    localStorage.setItem('mura.settings', JSON.stringify({ showNote: false }))
    expect(loadSettings().showNote).toBe(false)
  })

  it('goes back to the defaults if the saved settings are broken', () => {
    localStorage.setItem('mura.settings', '{not json')
    expect(loadSettings()).toEqual({ instrument: 'alto', showNote: true })
    localStorage.setItem('mura.settings', JSON.stringify({ showNote: 'yes' }))
    expect(loadSettings()).toEqual({ instrument: 'alto', showNote: true })
  })
})
