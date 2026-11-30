// Working with the MusicXML that comes back from the scanner:
// - mergePages: one score from the pages scanned one by one, without homr's made-up
//   instrument names
// - checkScore: how many bars, and which ones Murora is unsure about

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n'

function parse(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml')
}

function childElements(parent: Element, name: string): Element[] {
  return Array.from(parent.children).filter((child) => child.tagName === name)
}

function text(parent: Element, name: string): string | null {
  return parent.getElementsByTagName(name)[0]?.textContent?.trim() ?? null
}

/**
 * Joins pages into one score. Each later page starts on a new page, like the original.
 *
 * homr can't read the instrument from the page, so it names every one-staff part
 * "Voice" and every two-staff part "Piano". Those guesses are cleared, so the sheet
 * doesn't print a wrong name at the start of the music.
 */
export function mergePages(pages: string[]): string {
  const [first, ...rest] = pages.map(parse)
  const parts = childElements(first.documentElement, 'part')
  for (const name of ['part-name', 'instrument-name']) {
    for (const element of Array.from(first.getElementsByTagName(name))) element.textContent = ''
  }

  for (const page of rest) {
    childElements(page.documentElement, 'part').forEach((part, index) => {
      const target = parts[index]
      if (!target) return // a page with more parts than page 1: rare, left out for now
      childElements(part, 'measure').forEach((measure, measureIndex) => {
        const copy = first.importNode(measure, true) as Element
        if (measureIndex === 0) {
          const print = childElements(copy, 'print')[0] ?? first.createElement('print')
          print.setAttribute('new-page', 'yes')
          copy.insertBefore(print, copy.firstChild)
        }
        target.appendChild(copy)
      })
    })
  }

  // homr numbers each page's bars from 1, so number them again
  for (const part of parts) {
    childElements(part, 'measure').forEach((measure, index) => {
      measure.setAttribute('number', String(index + 1))
    })
  }
  return XML_DECLARATION + new XMLSerializer().serializeToString(first.documentElement)
}

/**
 * How long each voice lasts in a bar, in divisions, keyed "staff/voice". Chord notes
 * share the first note's time; a <forward> (a gap) without its own voice belongs to
 * the voice before it.
 */
export function voiceTotals(measure: Element): Map<string, number> {
  const voices = new Map<string, number>()
  let voice = '1/1'
  for (const element of Array.from(measure.children)) {
    const isNote = element.tagName === 'note'
    if (!isNote && element.tagName !== 'forward') continue
    if (isNote && (element.getElementsByTagName('chord').length > 0 ||
      element.getElementsByTagName('grace').length > 0)) continue
    if (isNote || text(element, 'voice')) {
      voice = `${text(element, 'staff') ?? '1'}/${text(element, 'voice') ?? '1'}`
    }
    voices.set(voice, (voices.get(voice) ?? 0) + Number(text(element, 'duration') ?? 0))
  }
  return voices
}

export type UnsureReason = 'rhythm' | 'clef' | 'multi-rest'
export type UnsureBar = { bar: number; reasons: UnsureReason[] }
export type ScoreCheck = { bars: number; unsure: UnsureBar[] }

/**
 * Finds the bars homr most likely got wrong, so the player only checks those:
 * - rhythm: the notes don't add up to the time signature (homr misread a note's length)
 * - clef: a different clef from the rest of the piece (a shadow over a treble clef
 *   was read as bass clef in testing)
 * - multi-rest: homr sometimes gets the number of bars wrong
 */
export function checkScore(xml: string): ScoreCheck {
  const parts = childElements(parse(xml).documentElement, 'part')
  const barCount = parts[0] ? childElements(parts[0], 'measure').length : 0
  const reasons = new Map<number, Set<UnsureReason>>()
  const flag = (bar: number, reason: UnsureReason) => {
    if (!reasons.has(bar)) reasons.set(bar, new Set())
    reasons.get(bar)!.add(reason)
  }

  for (const part of parts) {
    const measures = childElements(part, 'measure')
    let divisions = 1
    let beats = 4
    let beatType = 4
    let restBarsLeft = 0 // bars still covered by a multi-bar rest

    measures.forEach((measure, index) => {
      const bar = index + 1
      for (const attributes of childElements(measure, 'attributes')) {
        const newDivisions = Number(text(attributes, 'divisions'))
        if (newDivisions > 0) divisions = newDivisions
        const time = attributes.getElementsByTagName('time')[0]
        if (time && Number(text(time, 'beats')) > 0) {
          beats = Number(text(time, 'beats'))
          beatType = Number(text(time, 'beat-type')) || 4
        }
      }

      const multiRest = Number(measure.getElementsByTagName('multiple-rest')[0]?.textContent)
      if (multiRest > 0) {
        flag(bar, 'multi-rest')
        restBarsLeft = multiRest
      }
      if (restBarsLeft > 0) {
        restBarsLeft -= 1
        return // the bars of a multi-bar rest have no notes to check
      }

      const voices = voiceTotals(measure)
      const expected = (divisions * 4 * beats) / beatType
      const isEnd = index === 0 || index === measures.length - 1 // pickup bars may be short
      for (const total of voices.values()) {
        if (total === 0) continue
        const tooShort = total < expected - 0.001
        const tooLong = total > expected + 0.001
        if (tooLong || (tooShort && !isEnd)) flag(bar, 'rhythm')
      }
    })

  }

  for (const run of unusualClefRuns(xml)) {
    for (const bar of run.bars) flag(bar, 'clef')
  }

  const unsure = [...reasons.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bar, why]) => ({ bar, reasons: [...why] }))
  return { bars: barCount, unsure }
}

export type Clef = { sign: string; line: number }
/** Bars in a row read in a clef other than the one most of the piece uses, per staff. */
export type ClefRun = { part: number; staff: string; bars: number[]; found: Clef; usual: Clef }

export function unusualClefRuns(xml: string): ClefRun[] {
  const runs: ClefRun[] = []
  childElements(parse(xml).documentElement, 'part').forEach((part, partIndex) => {
    // The clef each staff is in at each bar
    const now = new Map<string, Clef>()
    const perBar: Map<string, Clef>[] = []
    for (const measure of childElements(part, 'measure')) {
      for (const clef of Array.from(measure.getElementsByTagName('clef'))) {
        now.set(clef.getAttribute('number') ?? '1', {
          sign: text(clef, 'sign') ?? 'G',
          line: Number(text(clef, 'line') ?? 2),
        })
      }
      perBar.push(new Map(now))
    }
    const key = (clef: Clef) => `${clef.sign}${clef.line}`
    for (const staff of new Set(perBar.flatMap((bar) => [...bar.keys()]))) {
      // The clef most bars use
      const counts = new Map<string, { clef: Clef; count: number }>()
      for (const bar of perBar) {
        const clef = bar.get(staff)
        if (!clef) continue
        const entry = counts.get(key(clef)) ?? { clef, count: 0 }
        entry.count += 1
        counts.set(key(clef), entry)
      }
      const usual = [...counts.values()].sort((a, b) => b.count - a.count)[0].clef
      let run: ClefRun | null = null
      perBar.forEach((bar, index) => {
        const clef = bar.get(staff)
        if (clef && key(clef) !== key(usual)) {
          if (run && key(run.found) === key(clef) && run.bars.at(-1) === index) {
            run.bars.push(index + 1)
          } else {
            run = { part: partIndex, staff, bars: [index + 1], found: clef, usual }
            runs.push(run)
          }
        } else {
          run = null
        }
      })
    }
  })
  return runs
}
