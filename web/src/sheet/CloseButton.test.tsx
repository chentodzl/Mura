import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CloseButton } from './CloseButton'

function renderClose(warn: boolean) {
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(
    <>
      <CloseButton warn={warn} onClose={onClose} />
      <p>The sheet</p>
    </>,
  )
  return { user, onClose }
}

describe('CloseButton', () => {
  it('closes straight away when nothing would be lost', async () => {
    const { user, onClose } = renderClose(false)
    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('asks first, starting on Stay, and closes from Close', async () => {
    const { user, onClose } = renderClose(true)
    await user.click(screen.getByRole('button', { name: 'Close' }))

    const warning = screen.getByRole('alertdialog', { name: 'Close this sheet?' })
    expect(warning).toHaveAccessibleDescription('Mura will forget this sheet and all your fixes.')
    expect(screen.getByRole('button', { name: 'Stay' })).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()

    // The panel's own Close, not the × (both are named Close)
    await user.click(screen.getAllByRole('button', { name: 'Close' })[1])
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('keeps the sheet from Stay, Escape or a tap elsewhere', async () => {
    const { user, onClose } = renderClose(true)
    const cross = screen.getByRole('button', { name: 'Close' })

    await user.click(cross)
    await user.click(screen.getByRole('button', { name: 'Stay' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(cross).toHaveFocus()

    await user.click(cross)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    await user.click(cross)
    await user.click(screen.getByText('The sheet'))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    expect(onClose).not.toHaveBeenCalled()
  })
})
