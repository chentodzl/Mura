import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { readBarChecks } from './barChecks'
import { ReviewScreen } from './ReviewScreen'
import { editReview, finishReview, startReview, type ReviewState } from './reviewState'
import { noteName, parseScore } from './scoreEdit'

// The real sheet needs a browser to draw; this one offers a button per bar and a note to tap,
// and shows what the screen asked it to highlight
vi.mock('./ReviewSheet', () => ({
  ReviewSheet: (props: {
    xml: string
    visible?: boolean
    marks: Map<number, string>
    labels: Map<number, string>
    selectedBars: number[]
    onBarTap: (bar: number) => void
    onNoteTap: (ref: { part: number; bar: number; index: number }) => void
    landOn?: unknown
    topBarRef?: { current: (() => unknown) | null }
  }) => {
    // Pretend bar 6 is at the top of the screen, 120 px down
    if (props.visible && props.topBarRef) props.topBarRef.current = () => ({ bar: 6, y: 120 })
    const bars = (props.xml.match(/<measure /g) ?? []).length
    return (
      <div>
        {Array.from({ length: bars }, (_, i) => (
          <button type="button" key={i} onClick={() => props.onBarTap(i + 1)}>
            tap bar {i + 1}
          </button>
        ))}
        <button type="button" onClick={() => props.onNoteTap({ part: 0, bar: 6, index: 0 })}>
          tap a note in bar 6
        </button>
        <button type="button" onClick={() => props.onNoteTap({ part: 0, bar: 3, index: 0 })}>
          tap the note in bar 3
        </button>
        <button type="button" onClick={() => props.onNoteTap({ part: 0, bar: 8, index: 0 })}>
          tap the rest in bar 8
        </button>
        <button type="button" onClick={() => props.onNoteTap({ part: 0, bar: 2, index: 0 })}>
          tap the first note in bar 2
        </button>
        <output data-testid="marks">{JSON.stringify([...props.marks])}</output>
        <output data-testid="labels">{JSON.stringify([...props.labels])}</output>
        <output data-testid="selected">{JSON.stringify(props.selectedBars)}</output>
        <output data-testid="visible">{String(props.visible)}</output>
        <output data-testid="land-on">{JSON.stringify(props.landOn)}</output>
      </div>
    )
  },
}))

const note = (step: string, octave: number, beats: number) =>
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${beats}</duration><type>quarter</type><voice>1</voice><!-- imgpos: ${100 * beats}, 200 --></note>`
const rest = (extra = '') => `${extra}<note><rest measure="yes"/><duration>4</duration><voice>1</voice></note>`

// Bars 1–2 read in bass clef, bar 3 short a beat, bars 4–5 a 2-bar rest, bar 6 fine
const XML = `<score-partwise><part-list/><part id="P1">
  <measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>${note('G', 2, 4)}</measure>
  <measure number="2">${note('B', 2, 4)}</measure>
  <measure number="3"><attributes><clef><sign>G</sign><line>2</line></clef></attributes>${note('C', 5, 3)}</measure>
  <measure number="4">${rest('<attributes><measure-style><multiple-rest>2</multiple-rest></measure-style></attributes>')}</measure>
  <measure number="5">${rest()}</measure>
  <measure number="6">${note('D', 5, 4)}</measure>
  <measure number="7">${note('E', 5, 4)}</measure>
  <measure number="8"><note><rest/><duration>3</duration><voice>1</voice><type>quarter</type><dot/></note></measure>
</part></score-partwise>`

function setup(extra: Partial<ReviewState> = {}) {
  const onBack = vi.fn()
  const onDone = vi.fn()
  const onChange = vi.fn()
  render(
    <ReviewScreen
      initial={{ ...startReview(XML), ...extra }}
      pages={[{ url: 'blob:page-1' }]}
      name="Jayden Normal"
      onChange={onChange}
      onBack={onBack}
      onDone={onDone}
    />,
  )
  return { onBack, onDone, onChange, user: userEvent.setup() }
}

const heading = (name: string | RegExp) => screen.getByRole('heading', { name })
const panel = () => within(screen.getByRole('region', { name: 'Check this bar' }))
const header = () => within(screen.getByRole('banner'))
const levels = () => within(screen.getByRole('group', { name: 'Check this bar for:' }))
const json = (id: string) => JSON.parse(screen.getByTestId(id).textContent ?? 'null')

async function finish(user: ReturnType<typeof userEvent.setup>, onDone: ReturnType<typeof vi.fn>) {
  await user.click(header().getByRole('button', { name: 'Done' }))
  await user.click(screen.getByRole('button', { name: 'Start practising' }))
  return parseScore(await (onDone.mock.calls[0][0] as File).text())
}

describe('ReviewScreen', () => {
  it('starts at the first thing to check', () => {
    setup()
    expect(heading('Check your music')).toBeInTheDocument()
    expect(heading('Bars 1–2 · bass clef?')).toBeInTheDocument()
    expect(screen.getByText('Bars 1–2 · 1 of 3 to check')).toBeInTheDocument()
    expect(json('marks')).toEqual([[1, 'unsure'], [2, 'unsure'], [3, 'unsure'], [4, 'unsure']])
    expect(json('selected')).toEqual([1, 2])
  })

  it('puts the treble clef back, then goes on to the next item', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'Change to treble clef' }))

    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    expect(json('marks')).toContainEqual([1, 'done'])
    const doc = await finish(user, onDone)
    expect(noteName(doc, { part: 0, bar: 1, index: 0 })).toBe('E4')
    expect(noteName(doc, { part: 0, bar: 2, index: 0 })).toBe('G4')
  })

  it('passes on each fix as it is made, so it can be saved', async () => {
    const { user, onChange } = setup()
    await user.click(screen.getByRole('button', { name: 'Change to treble clef' }))

    const latest = onChange.mock.lastCall![0] as ReviewState
    expect(latest.done).toHaveLength(1)
    expect(noteName(parseScore(latest.xml), { part: 0, bar: 1, index: 0 })).toBe('E4')
  })

  it('can keep the clef as it is', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'Bass clef is right' }))
    const doc = await finish(user, onDone)
    expect(noteName(doc, { part: 0, bar: 1, index: 0 })).toBe('G2')
  })

  it('shows how far off a bar with a rhythm problem is, with no level to choose', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Next bar to check' }))

    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    expect(panel().getByText('3 of 4 beats · 1 short')).toBeInTheDocument()
    expect(panel().getByText('Tap and fix the note or rest whose length looks wrong. It may help to compare with the Original.')).toBeInTheDocument()
    expect(panel().getByText('Until it adds up, Mura only listens for the pitch in this bar.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Check this bar for:' })).not.toBeInTheDocument()
    expect(json('labels')).toEqual([[3, 'Pitch only']])

    // Fixed: back on the bar, it adds up and is checked fully
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    await user.click(panel().getByRole('button', { name: 'Whole note' }))
    await user.click(panel().getByRole('button', { name: 'Done' }))
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    expect(panel().getByText('✓ 4 of 4 beats')).toBeInTheDocument()
    expect(panel().getByText('This bar adds up now, so Mura checks it fully.')).toBeInTheDocument()
    expect(json('labels')).toEqual([])
  })

  it('fixes a rest count, moving later bars along', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'Previous bar to check' }))
    expect(heading('Bar 4 · a rest for 2 bars')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'More bars' }))
    await user.click(screen.getByRole('button', { name: 'More bars' }))
    expect(heading('Bar 4 · a rest for 4 bars')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Done' }))

    const doc = await finish(user, onDone)
    expect(doc.getElementsByTagName('measure')).toHaveLength(10) // 8 bars, and 2 more of rest
    expect(doc.getElementsByTagName('multiple-rest')[0].textContent).toBe('4')
    expect(noteName(doc, { part: 0, bar: 8, index: 0 })).toBe('D5') // was bar 6
  })

  it('keeps the bar arrows and the Scanned / Original switch in the panel, always on screen', () => {
    setup()
    expect(panel().getByRole('button', { name: 'Previous bar to check' })).toBeInTheDocument()
    expect(panel().getByRole('button', { name: 'Next bar to check' })).toBeInTheDocument()
    expect(panel().getByText('Bars 1–2 · 1 of 3 to check')).toBeInTheDocument()
    const show = within(panel().getByRole('group', { name: 'Show' }))
    expect(show.getByRole('button', { name: 'Scanned', pressed: true })).toBeInTheDocument()
    expect(show.getByRole('button', { name: 'Original', pressed: false })).toBeInTheDocument()
    // The whole-piece setting stays at the top
    expect(panel().queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('keeps the scanned music drawn while the original shows, so switching back is instant', async () => {
    const { user } = setup()
    const sheet = screen.getByTestId('visible')
    await user.click(screen.getByRole('button', { name: 'Original' }))

    expect(screen.getByTestId('visible')).toBe(sheet) // the same drawing, not a new one
    expect(sheet).toHaveTextContent('false')
    expect(sheet).not.toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Scanned' }))
    expect(sheet).toHaveTextContent('true')
    expect(sheet).toBeVisible()
  })

  it('opens the original at the bar that was at the top of the scanned music', async () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Original' }))
    const image = screen.getByRole('img', { name: 'Page 1 of your music' })
    image.getBoundingClientRect = () => ({ top: 0, height: 1300 }) as DOMRect
    Object.defineProperty(image, 'naturalWidth', { value: 1000 })
    Object.defineProperty(image, 'naturalHeight', { value: 1300 })
    fireEvent.load(image)

    // Bar 6's note sits 200 px down the page; its box starts 35 px above that
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 165 - 120)
    scrollBy.mockRestore()
  })

  it('keeps the same bar selected when switching views', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Next bar to check' }))
    await user.click(screen.getByRole('button', { name: 'Original' }))
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Scanned' }))
    expect(json('selected')).toEqual([3])
  })

  it('steps through the items with the arrows', async () => {
    const { user } = setup()
    const next = screen.getByRole('button', { name: 'Next bar to check' })
    await user.click(next)
    expect(screen.getByText('Bar 3 · 2 of 3 to check')).toBeInTheDocument()
    await user.click(next)
    expect(screen.getByText('Bar 4 · 3 of 3 to check')).toBeInTheDocument()
    await user.click(next)
    expect(screen.getByText('Bars 1–2 · 1 of 3 to check')).toBeInTheDocument()
  })

  it('lets any bar be set, by tapping it', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'tap bar 6' }))
    expect(heading('Bar 6')).toBeInTheDocument()
    expect(levels().getAllByRole('button').map((b) => b.textContent)).toEqual(['Check everything', 'Pitch only', 'Skip this bar'])
    expect(screen.getByRole('combobox', { name: 'Whole piece:' })).toHaveTextContent(/^Check everythingPitch only$/)
    await user.click(screen.getByRole('button', { name: 'Skip this bar' }))
    expect(json('labels')).toContainEqual([6, 'Skip this bar'])

    await user.click(panel().getByRole('button', { name: 'Done' }))
    expect(heading('Bars 1–2 · bass clef?')).toBeInTheDocument()
  })

  it('tapping a flagged bar opens its item', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'tap bar 4' }))
    expect(heading('Bar 4 · a rest for 2 bars')).toBeInTheDocument()
  })

  it('moves a tapped note up a step and gives it a flat', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'tap a note in bar 6' }))
    expect(heading('Note in bar 6: D5')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Up a step' }))
    await user.click(screen.getByRole('button', { name: 'Flat' }))
    expect(heading('Note in bar 6: E♭5')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Done' }))

    expect(heading('Bars 1–2 · bass clef?')).toBeInTheDocument()
    const doc = await finish(user, onDone)
    expect(noteName(doc, { part: 0, bar: 6, index: 0 })).toBe('E♭5')
  })

  it('fixes a note’s length, and checks the bar fully once its notes add up', async () => {
    const { user, onDone } = setup()
    // Bar 3 has one note lasting 3 beats in 4/4; Mura checks it for pitch only
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    expect(heading('Note in bar 3: C5')).toBeInTheDocument()
    expect(panel().getByText('3 of 4 beats · 1 short')).toBeInTheDocument()
    expect(panel().getByText('Mura checks bar 3 for pitch only until its notes add up.')).toBeInTheDocument()
    expect(json('labels')).toEqual([[3, 'Pitch only']])

    await user.click(panel().getByRole('button', { name: 'Whole note' }))
    expect(panel().getByRole('button', { name: 'Whole note' })).toHaveAttribute('aria-pressed', 'true')
    expect(panel().getByText('✓ 4 of 4 beats')).toBeInTheDocument()
    expect(
      panel().getByText('Bar 3 adds up now, so Mura checks it like the rest of the piece: Check everything.'),
    ).toBeInTheDocument()
    expect(json('labels')).toEqual([])
    expect(json('marks')).toContainEqual([3, 'done']) // checked now, not red, without "Next bar"

    // Too long again: back to pitch only, and to check again
    await user.click(panel().getByRole('button', { name: 'Dotted' }))
    expect(panel().getByText('6 of 4 beats · 2 too long')).toBeInTheDocument()
    expect(json('labels')).toEqual([[3, 'Pitch only']])
    expect(json('marks')).toContainEqual([3, 'unsure'])

    await user.click(panel().getByRole('button', { name: 'Dotted' }))
    expect(json('marks')).toContainEqual([3, 'done'])
    await user.click(panel().getByRole('button', { name: 'Done' }))
    const doc = await finish(user, onDone)
    const fixed = doc.getElementsByTagName('measure')[2].getElementsByTagName('note')[0]
    expect(fixed.getElementsByTagName('type')[0].textContent).toBe('whole')
    expect(readBarChecks(doc).bars.has(3)).toBe(false)
  })

  it('counts a bar as checked once its notes add up, even when the player jumps elsewhere', async () => {
    const { user, onChange } = setup()
    await user.click(screen.getByRole('button', { name: 'Next bar to check' }))
    expect(screen.getByText('Bar 3 · 2 of 3 to check')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    await user.click(panel().getByRole('button', { name: 'Whole note' }))

    await user.click(screen.getByRole('button', { name: 'tap bar 6' }))
    expect(json('marks')).toContainEqual([3, 'done'])
    expect((onChange.mock.lastCall![0] as ReviewState).done).toEqual(['rhythm-3'])
    expect(screen.getByRole('button', { name: 'Next bar to check' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next bar to check' }))
    expect(screen.queryByText(/Bar 3 ·/)).not.toBeInTheDocument() // the arrows skip it now
  })

  it('opens a bar again when Reset bar undoes the player’s fix', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    await user.click(panel().getByRole('button', { name: 'Whole note' }))
    expect(json('marks')).toContainEqual([3, 'done'])
    await user.click(panel().getByRole('button', { name: 'Reset bar' }))
    expect(json('marks')).toContainEqual([3, 'unsure'])
  })

  it('fixes a rest’s length: a whole rest fills the bar', async () => {
    const { user, onDone } = setup()
    // The last bar's rest was read as a dotted quarter, but it rests for the whole bar
    await user.click(screen.getByRole('button', { name: 'tap the rest in bar 8' }))
    expect(heading('Rest in bar 8')).toBeInTheDocument()
    expect(panel().queryByRole('group', { name: 'Pitch' })).not.toBeInTheDocument()
    expect(panel().getByText('3 of 4 beats · 1 short')).toBeInTheDocument()
    expect(panel().getByRole('button', { name: 'Quarter rest' })).toHaveAttribute('aria-pressed', 'true')
    expect(panel().getByRole('button', { name: 'Dotted' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(panel().getByRole('button', { name: 'Whole rest (the whole bar)' }))
    expect(panel().getByText('✓ 4 of 4 beats')).toBeInTheDocument()
    expect(panel().getByRole('button', { name: 'Dotted' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(panel().getByRole('button', { name: 'Dotted' })) // a whole-bar rest can't be dotted
    expect(panel().getByText('✓ 4 of 4 beats')).toBeInTheDocument()

    await user.click(panel().getByRole('button', { name: 'Done' }))
    const doc = await finish(user, onDone)
    expect(doc.getElementsByTagName('measure')[7].getElementsByTagName('rest')[0].getAttribute('measure')).toBe('yes')
  })

  it('adds a note after the tapped one, removes it again, and swaps a note for a rest', async () => {
    const { user, onDone } = setup()
    // Bar 3: one note lasting 3 beats in 4/4
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    await user.click(panel().getByRole('button', { name: 'Add after' }))
    expect(heading('Note in bar 3: C5')).toBeInTheDocument() // the copy, selected
    expect(panel().getByText('6 of 4 beats · 2 too long')).toBeInTheDocument()

    await user.click(panel().getByRole('button', { name: 'Remove' }))
    expect(panel().getByText('3 of 4 beats · 1 short')).toBeInTheDocument()
    // The last note in a bar can't be removed
    expect(panel().queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()

    await user.click(panel().getByRole('button', { name: 'Make it a rest' }))
    expect(heading('Rest in bar 3')).toBeInTheDocument()
    expect(panel().queryByRole('group', { name: 'Pitch' })).not.toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Make it a note' }))
    expect(heading('Note in bar 3: B4')).toBeInTheDocument() // no other note to take a pitch from

    await user.click(panel().getByRole('button', { name: 'Done' }))
    const doc = await finish(user, onDone)
    expect(doc.getElementsByTagName('measure')[2].getElementsByTagName('note')).toHaveLength(1)
  })

  it('leaves a bar’s level alone when the player chose it', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Next bar to check' }))
    await user.click(screen.getByRole('button', { name: 'Next bar' })) // bar 3 checked as it is
    await user.click(screen.getByRole('button', { name: 'tap bar 3' })) // its level can be chosen now
    await user.click(levels().getByRole('button', { name: 'Skip this bar' }))
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    await user.click(panel().getByRole('button', { name: 'Whole note' }))
    expect(json('labels')).toEqual([[3, 'Skip this bar']])
    expect(panel().queryByText(/adds up now/)).not.toBeInTheDocument()
  })

  it('saves the bar checks in the finished sheet, named after the music', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'tap bar 6' }))
    await user.click(screen.getByRole('button', { name: 'Skip this bar' }))
    const doc = await finish(user, onDone)

    expect((onDone.mock.calls[0][0] as File).name).toBe('Jayden Normal.musicxml')
    const checks = readBarChecks(doc)
    expect(checks.piece).toBe('everything')
    expect([...checks.bars]).toEqual([[3, 'pitch-only'], [6, 'skip']])
  })

  it('sums up before practising, and says what is still open', async () => {
    const { user } = setup()
    await user.click(header().getByRole('button', { name: 'Done' }))
    expect(heading('3 items still to check')).toBeInTheDocument()
    expect(
      screen.getByText('Mura will check every bar fully, except bar 3 for pitch only. You can change any bar later.'),
    ).toBeInTheDocument()
  })

  it('sums up bars at the same level together', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'tap bar 6' }))
    await user.click(levels().getByRole('button', { name: 'Pitch only' }))
    await user.click(screen.getByRole('button', { name: 'tap bar 7' }))
    await user.click(levels().getByRole('button', { name: 'Skip this bar' }))
    await user.click(header().getByRole('button', { name: 'Done' }))
    expect(
      screen.getByText(
        'Mura will check every bar fully, except 2 bars for pitch only and bar 7, which is skipped. You can change any bar later.',
      ),
    ).toBeInTheDocument()
  })

  it('steps through only the group chosen on the ready screen', async () => {
    const { user } = setup({ scope: 'important' })
    expect(heading('Bars 1–2 · bass clef?')).toBeInTheDocument()
    expect(screen.getByText('Bars 1–2 · 1 of 2 to check')).toBeInTheDocument() // the clef and the rest, not bar 3
    await user.click(screen.getByRole('button', { name: 'Next bar to check' }))
    expect(heading('Bar 4 · a rest for 2 bars')).toBeInTheDocument()

    // A bar from the other group can still be tapped and checked
    await user.click(screen.getByRole('button', { name: 'tap bar 3' }))
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    expect(screen.getByText('Bar 3')).toBeInTheDocument()
  })

  it('steps through the rhythm bars only, when that group was chosen', async () => {
    const { user } = setup({ scope: 'rhythm' })
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    expect(screen.getByText('Bar 3 · 1 of 1 to check')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next bar' }))
    expect(heading('All 1 item checked')).toBeInTheDocument()
  })

  it('says when everything has been checked', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Change to treble clef' }))
    await user.click(screen.getByRole('button', { name: 'Next bar' }))
    await user.click(panel().getByRole('button', { name: 'Done' })) // the rest count, as it is
    expect(heading('All 3 items checked')).toBeInTheDocument()
    expect(screen.getByText('All checked')).toBeInTheDocument()
  })

  it('hands back everything done so far when going back', async () => {
    const { user, onBack } = setup()
    await user.click(screen.getByRole('button', { name: 'Change to treble clef' }))
    await user.click(screen.getByRole('button', { name: /back/i }))

    const state = onBack.mock.calls[0][0]
    expect(state.done).toEqual(['clef-0-1-1'])
    expect(state.xml).toContain('<sign>G</sign>')
  })

  it('shows a bar Mura fixed itself, and lets the player undo the fix', async () => {
    // 2/4 at 8 steps a quarter: bar 2's eight "32nds" fill only 1 beat
    const n = (type: string, duration: number) =>
      `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`
    const eighths = n('eighth', 4).repeat(4)
    const fixable = `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>${eighths}</measure><measure number="2">${n('32nd', 1).repeat(8)}</measure><measure number="3">${eighths}</measure></part></score-partwise>`
    const user = userEvent.setup()
    render(
      <ReviewScreen
        initial={{ ...startReview(fixable), scope: 'fixed' }}
        pages={[{ url: 'blob:page-1' }]}
        name="Jayden Hard"
        onBack={vi.fn()}
        onDone={vi.fn()}
      />,
    )

    expect(heading('Bar 2 · fixed by Mura')).toBeInTheDocument()
    expect(panel().getByText('✓ 2 of 2 beats')).toBeInTheDocument()
    expect(panel().getByText('Mura changed these 32nds to 16ths so the bar adds up.')).toBeInTheDocument()
    expect(json('marks')).toEqual([[2, 'fixed']])
    expect(json('labels')).toEqual([])

    await user.click(panel().getByRole('button', { name: 'Undo' }))
    expect(panel().getByText('1 of 2 beats · 1 short')).toBeInTheDocument()
    expect(
      panel().getByText('Back to how Mura first read it. Until it adds up, Mura only listens for the pitch in this bar.'),
    ).toBeInTheDocument()
    expect(json('marks')).toEqual([[2, 'unsure']])
    expect(json('labels')).toEqual([[2, 'Pitch only']])

    await user.click(panel().getByRole('button', { name: 'Use Mura’s fix' }))
    expect(panel().getByText('✓ 2 of 2 beats')).toBeInTheDocument()
    expect(json('labels')).toEqual([])

    await user.click(panel().getByRole('button', { name: 'Next bar' }))
    expect(heading('All 1 item checked')).toBeInTheDocument()
  })

  it('offers Reset bar instead of Undo once the player changed a bar Mura fixed', async () => {
    const n = (type: string, duration: number) =>
      `<note><pitch><step>C</step><octave>5</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`
    const eighths = n('eighth', 4).repeat(4)
    const fixable = `<score-partwise><part-list/><part id="P1"><measure number="1"><attributes><divisions>8</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>${eighths}</measure><measure number="2">${n('32nd', 1).repeat(8)}</measure><measure number="3">${eighths}</measure></part></score-partwise>`
    const user = userEvent.setup()
    const onDone = vi.fn()
    render(<ReviewScreen initial={{ ...startReview(fixable), scope: 'fixed' }} pages={[]} name="Jayden Hard" onBack={vi.fn()} onDone={onDone} />)
    expect(panel().queryByRole('button', { name: 'Reset bar' })).not.toBeInTheDocument() // nothing changed yet

    await user.click(screen.getByRole('button', { name: 'tap the first note in bar 2' }))
    await user.click(panel().getByRole('button', { name: 'Remove' }))
    expect(panel().getByRole('button', { name: 'Reset bar' })).toBeInTheDocument() // beside Done
    await user.click(panel().getByRole('button', { name: 'Done' }))
    expect(panel().queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(panel().getByText('1¾ of 2 beats · ¼ short')).toBeInTheDocument()

    await user.click(panel().getByRole('button', { name: 'Reset bar' }))
    expect(panel().getByText('✓ 2 of 2 beats')).toBeInTheDocument() // Mura's fix is back
    expect(panel().getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    expect(panel().queryByRole('button', { name: 'Reset bar' })).not.toBeInTheDocument()

    const doc = await finish(user, onDone)
    const types = Array.from(doc.getElementsByTagName('measure')[1].getElementsByTagName('type')).map((t) => t.textContent)
    expect(types).toEqual(Array(8).fill('16th'))
  })

  it('resets a bar the player changed, back to how Mura read it', async () => {
    const { user, onDone } = setup()
    // Bar 3: one note lasting 3 beats; make it a whole note, then add a note after it
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    expect(panel().queryByRole('button', { name: 'Reset bar' })).not.toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Whole note' }))
    await user.click(panel().getByRole('button', { name: 'Add after' }))
    expect(panel().getByText('8 of 4 beats · 4 too long')).toBeInTheDocument()

    await user.click(panel().getByRole('button', { name: 'Reset bar' }))
    // As Mura read it, and checked for pitch only again
    await user.click(screen.getByRole('button', { name: 'tap bar 3' }))
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    expect(panel().getByText('3 of 4 beats · 1 short')).toBeInTheDocument()
    expect(json('labels')).toEqual([[3, 'Pitch only']])
    expect(panel().queryByRole('button', { name: 'Reset bar' })).not.toBeInTheDocument()

    const doc = await finish(user, onDone)
    const bar3 = doc.getElementsByTagName('measure')[2]
    expect(bar3.getElementsByTagName('note')).toHaveLength(1)
    expect(bar3.getElementsByTagName('duration')[0].textContent).toBe('3')
  })

  it('keeps a clef fix when a bar is reset', async () => {
    const { user, onDone } = setup()
    await user.click(screen.getByRole('button', { name: 'Change to treble clef' })) // bars 1–2
    await user.click(screen.getByRole('button', { name: 'tap bar 1' }))
    await user.click(screen.getByRole('button', { name: 'tap the note in bar 3' }))
    await user.click(panel().getByRole('button', { name: 'Whole note' }))
    await user.click(panel().getByRole('button', { name: 'Reset bar' }))

    const doc = await finish(user, onDone)
    expect(noteName(doc, { part: 0, bar: 1, index: 0 })).toBe('E4') // still in treble clef
  })

  it('shows the original page with the unsure bars marked', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Original' }))

    const image = screen.getByRole('img', { name: 'Page 1 of your music' })
    expect(image).toHaveAttribute('src', 'blob:page-1')
    expect(screen.getByText('Your page as you brought it in. Fixes are made on the scanned version.')).toBeInTheDocument()

    // Boxes appear once the image's size is known
    Object.defineProperty(image, 'naturalWidth', { value: 1000 })
    Object.defineProperty(image, 'naturalHeight', { value: 1300 })
    fireEvent.load(image)
    await user.click(screen.getByRole('button', { name: 'Bar 3' }))
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
  })
})

describe('ReviewScreen, editing from the practice page', () => {
  // A sheet whose checking was finished: the clef fixed, the rest count and bar 3 left as they were
  function checked(): ReviewState {
    const start = startReview(XML)
    return { ...start, done: start.items.filter((item) => item.kind !== 'rhythm').map((item) => item.id), scope: 'important' }
  }

  function setupEdit(initial: ReviewState = editReview(checked().xml, checked()), pages = [{ url: 'blob:page-1' }]) {
    const onDone = vi.fn()
    const onCancel = vi.fn()
    render(<ReviewScreen mode="edit" initial={initial} pages={pages} name="Jayden Normal" onDone={onDone} onCancel={onCancel} />)
    return { onDone, onCancel, user: userEvent.setup() }
  }

  it('starts with nothing picked: what to tap, and the whole piece level, in the panel', () => {
    setupEdit()

    expect(heading('Editing: Jayden Normal')).toBeInTheDocument()
    expect(header().getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(header().queryByRole('button', { name: /back/i })).not.toBeInTheDocument()
    expect(panel().getByText('Tap a note or rest to change it, or tap a bar to choose how strictly it’s checked.')).toBeInTheDocument()
    expect(panel().getByRole('combobox', { name: 'Whole piece:' })).toHaveValue('everything')
    expect(json('selected')).toEqual([])
    // No stepping through bars; the view switch is the corner arrow instead
    expect(screen.queryByRole('button', { name: 'Next bar to check' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show Scanned or Original' })).toBeInTheDocument()
  })

  it('keeps marking the bar whose notes still don’t add up', () => {
    setupEdit()
    expect(json('marks')).toContainEqual([3, 'unsure'])
  })

  it('changes a note, then hands back the edited sheet and its checking on Done', async () => {
    const { user, onDone } = setupEdit()

    await user.click(screen.getByRole('button', { name: 'tap a note in bar 6' }))
    await user.click(screen.getByRole('button', { name: 'Up a step' }))
    expect(heading('Note in bar 6: E5')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Done' }))
    expect(panel().getByText(/Tap a note or rest to change it/)).toBeInTheDocument()

    await user.click(header().getByRole('button', { name: 'Done' }))

    const [file, state] = onDone.mock.calls[0] as [File, ReviewState]
    expect(file.name).toBe('Jayden Normal.musicxml')
    expect(noteName(parseScore(await file.text()), { part: 0, bar: 6, index: 0 })).toBe('E5')
    expect(noteName(parseScore(state.xml), { part: 0, bar: 6, index: 0 })).toBe('E5')
  })

  it('chooses how strictly a bar is checked, then goes back to the start', async () => {
    const { user, onDone } = setupEdit()

    await user.click(screen.getByRole('button', { name: 'tap bar 7' }))
    await user.click(levels().getByRole('button', { name: 'Skip this bar' }))
    await user.click(panel().getByRole('button', { name: 'Done' }))
    expect(panel().getByText(/Tap a note or rest to change it/)).toBeInTheDocument()

    await user.click(header().getByRole('button', { name: 'Done' }))
    const doc = parseScore(await (onDone.mock.calls[0][0] as File).text())
    expect(readBarChecks(doc).bars.get(7)).toBe('skip')
  })

  it('goes back to the start after a bar whose notes don’t add up, not on to the next', async () => {
    const { user } = setupEdit()

    await user.click(screen.getByRole('button', { name: 'tap bar 3' }))
    expect(heading('Bar 3 · notes don’t add up')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Next bar' }))

    expect(panel().getByText(/Tap a note or rest to change it/)).toBeInTheDocument()
  })

  it('cancels straight away when nothing has changed', async () => {
    const { user, onCancel } = setupEdit()
    await user.click(header().getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('asks before throwing changes away', async () => {
    const { user, onCancel, onDone } = setupEdit()
    await user.click(screen.getByRole('button', { name: 'tap a note in bar 6' }))
    await user.click(screen.getByRole('button', { name: 'Up a step' }))

    await user.click(header().getByRole('button', { name: 'Cancel' }))
    expect(heading('Discard your changes?')).toBeInTheDocument()
    await user.click(panel().getByRole('button', { name: 'Keep editing' }))
    expect(onCancel).not.toHaveBeenCalled()
    expect(panel().getByText(/Tap a note or rest to change it/)).toBeInTheDocument()

    await user.click(header().getByRole('button', { name: 'Cancel' }))
    await user.click(panel().getByRole('button', { name: 'Discard changes' }))
    expect(onCancel).toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('offers Reset bar on a sheet saved without how Mura first read it', async () => {
    const file = finishReview(startReview(XML), 'Jayden Normal')
    const { user } = setupEdit(editReview(await file.text()))
    await user.click(screen.getByRole('button', { name: 'tap a note in bar 6' }))
    await user.click(screen.getByRole('button', { name: 'Up a step' }))

    await user.click(panel().getByRole('button', { name: 'Reset bar' }))

    await user.click(screen.getByRole('button', { name: 'tap a note in bar 6' }))
    expect(heading('Note in bar 6: D5')).toBeInTheDocument()
  })

  it('has no view switch without original pages', () => {
    setupEdit(undefined, [])
    expect(screen.queryByRole('button', { name: 'Show Scanned or Original' })).not.toBeInTheDocument()
  })
})

describe('editReview', () => {
  it('carries on from saved checking, looking at every item again', () => {
    const saved = { ...startReview(XML), scope: 'rhythm' as const }
    const state = editReview(saved.xml, saved)
    expect(state.items).toEqual(saved.items)
    expect(state.start).toEqual(saved.start)
    expect(state.scope).toBeUndefined()
  })

  it('gives saved checking without how Mura first read it a point to reset to', () => {
    const { start: _start, ...saved } = startReview(XML)
    expect(editReview(saved.xml, saved).start).toEqual({ xml: saved.xml, autoFixed: saved.autoFixed })
  })

  it('starts from the music alone for a sheet saved without its checking', async () => {
    const file = finishReview(startReview(XML), 'Jayden Normal')
    const state = editReview(await file.text())

    // Bar 3 doesn't add up and is still checked for pitch only, as Mura chose
    expect(state.items).toEqual([{ kind: 'rhythm', id: 'rhythm-3', bars: [3] }])
    expect(state.checks.bars.get(3)).toBe('pitch-only')
    expect(state.murasChoice).toEqual([3])
    // Reset bar goes back to how the sheet was before editing
    expect(state.start?.xml).toBe(state.xml)
  })
})
