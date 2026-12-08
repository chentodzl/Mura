import { useSyncExternalStore } from 'react'
import { DEFAULT_INSTRUMENT, isInstrument, type Instrument } from '../pitch/instruments'

// The player's settings, remembered in this browser between visits
export type Settings = {
  instrument: Instrument // which saxophone, so heard notes are named as written
  showNote: boolean // show the note being played, and how in tune it is
}

export const DEFAULT_SETTINGS: Settings = {
  instrument: DEFAULT_INSTRUMENT,
  showNote: true,
}

const KEY = 'mura.settings'
const listeners = new Set<() => void>()
let current = loadSettings()

// Reads the saved settings from this browser
export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    // Only known settings of the right type: an old or broken save can't break the app
    return {
      instrument: isInstrument(saved.instrument) ? saved.instrument : DEFAULT_SETTINGS.instrument,
      showNote: typeof saved.showNote === 'boolean' ? saved.showNote : DEFAULT_SETTINGS.showNote,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function getSettings(): Settings {
  return current
}

export function changeSettings(change: Partial<Settings>): void {
  current = { ...current, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // Storage can be off in private browsing: the change still lasts this visit
  }
  for (const listener of listeners) listener()
}

// For tests: forget everything, back to the defaults
export function resetSettings(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing saved to forget
  }
  current = loadSettings()
  for (const listener of listeners) listener()
}

// Redraws the component whenever a setting changes, wherever it was changed
export function useSettings(): Settings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSettings,
  )
}
