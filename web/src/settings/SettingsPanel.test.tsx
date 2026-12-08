import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { getSettings } from './settings'
import { SettingsPanel } from './SettingsPanel'

function gear() {
  return screen.getByRole('button', { name: 'Settings' })
}

async function renderOpen() {
  const user = userEvent.setup()
  render(<SettingsPanel />)
  await user.click(gear())
  return user
}

describe('SettingsPanel', () => {
  it('starts closed', () => {
    render(<SettingsPanel />)
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument()
    expect(gear()).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens when the gear is tapped, with the close button focused', async () => {
    await renderOpen()
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible()
    expect(gear()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Close settings' })).toHaveFocus()
  })

  it('shows alto saxophone as the instrument', async () => {
    await renderOpen()
    expect(screen.getByRole('combobox', { name: /instrument/i })).toHaveDisplayValue(
      'Alto saxophone',
    )
  })

  it('switches to tenor saxophone, and remembers it', async () => {
    const user = await renderOpen()
    const instrument = screen.getByRole('combobox', { name: /instrument/i })
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Alto saxophone',
      'Tenor saxophone',
    ])
    await user.selectOptions(instrument, 'Tenor saxophone')
    expect(instrument).toHaveDisplayValue('Tenor saxophone')
    expect(getSettings().instrument).toBe('tenor')
  })

  it('closes with the close button and puts focus back on the gear', async () => {
    const user = await renderOpen()
    await user.click(screen.getByRole('button', { name: 'Close settings' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(gear()).toHaveFocus()
  })

  it('closes with Escape', async () => {
    const user = await renderOpen()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes when the dimmed page beside it is tapped', async () => {
    const user = await renderOpen()
    await user.click(screen.getByTestId('settings-backdrop'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ignores Escape while closed', async () => {
    const user = userEvent.setup()
    render(<SettingsPanel />)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('has the note display switched on by default', async () => {
    await renderOpen()
    expect(screen.getByRole('switch', { name: /show the note you play/i })).toBeChecked()
  })

  it('switches the note display off, and remembers it', async () => {
    const user = await renderOpen()
    await user.click(screen.getByRole('switch', { name: /show the note you play/i }))
    expect(screen.getByRole('switch', { name: /show the note you play/i })).not.toBeChecked()
    expect(getSettings().showNote).toBe(false)
  })
})
