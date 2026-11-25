import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('shows the app name and main heading', () => {
    render(<App />)
    expect(screen.getByText('Murora')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: /practise with a friend/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Murora listens as you play and shows you what to improve.'),
    ).toBeInTheDocument()
  })

  it('lists the three practice steps in order', () => {
    render(<App />)
    const steps = screen.getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent('Bring in your music')
    expect(steps[1]).toHaveTextContent('Play along')
    expect(steps[2]).toHaveTextContent('See what to fix')
  })

  it('keeps the open button disabled until opening music is built', () => {
    render(<App />)
    expect(
      screen.getByRole('button', { name: /open sheet music/i }),
    ).toBeDisabled()
  })
})
