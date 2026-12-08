import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ExportButton } from './ExportButton'
import { exportName } from './exportName'

describe('exportName', () => {
  it('adds the MusicXML ending, once', () => {
    expect(exportName('Aurora')).toBe('Aurora.musicxml')
    expect(exportName('  Aurora.MusicXML ')).toBe('Aurora.musicxml')
  })

  it('swaps characters Mac or Windows refuse in a file name', () => {
    expect(exportName('Etude 3/4: fast')).toBe('Etude 3-4- fast.musicxml')
  })

  it('gives nothing for an empty name', () => {
    expect(exportName('   ')).toBeUndefined()
    expect(exportName('.musicxml')).toBeUndefined()
  })
})

describe('ExportButton', () => {
  const file = new File(['<score-partwise/>'], 'Aurora.musicxml')
  let clicked: { href: string; download: string }[]

  beforeEach(() => {
    clicked = []
    URL.createObjectURL = vi.fn(() => 'blob:aurora')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download })
    })
  })

  afterEach(() => vi.restoreAllMocks())

  async function openPanel() {
    const user = userEvent.setup()
    render(<ExportButton file={file} />)
    await user.click(screen.getByRole('button', { name: 'Export' }))
    return user
  }

  it('is a download icon, named Export for screen readers and on hover', () => {
    render(<ExportButton file={file} />)
    const button = screen.getByRole('button', { name: 'Export' })
    expect(button).toHaveTextContent('')
    expect(button).toHaveAttribute('title', 'Export')
  })

  it('saves the sheet under the name it starts with', async () => {
    const user = await openPanel()
    expect(screen.getByLabelText('File name')).toHaveValue('Aurora')

    await user.click(screen.getByRole('button', { name: 'Save file' }))

    expect(URL.createObjectURL).toHaveBeenCalledWith(file)
    expect(clicked).toEqual([{ href: 'blob:aurora', download: 'Aurora.musicxml' }])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Saved Aurora.musicxml')
  })

  it('saves under a new name typed in, with Return', async () => {
    const user = await openPanel()
    await user.clear(screen.getByLabelText('File name'))
    await user.type(screen.getByLabelText('File name'), 'Aurora fixed{Enter}')

    expect(clicked[0].download).toBe('Aurora fixed.musicxml')
  })

  it('asks for a name instead of saving without one', async () => {
    const user = await openPanel()
    await user.clear(screen.getByLabelText('File name'))
    await user.click(screen.getByRole('button', { name: 'Save file' }))

    expect(clicked).toEqual([])
    expect(screen.getByText('Enter a file name first')).toBeInTheDocument()

    await user.type(screen.getByLabelText('File name'), 'A')
    expect(screen.queryByText('Enter a file name first')).not.toBeInTheDocument()
  })

  it('closes without saving from Cancel or Escape', async () => {
    const user = await openPanel()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(clicked).toEqual([])
  })
})
