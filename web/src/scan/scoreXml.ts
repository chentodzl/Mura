// Working with the MusicXML that comes back from the scanner:
// - mergePages: one score from the pages scanned one by one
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

/** Joins pages into one score. Each later page starts on a new page, like the original. */
export function mergePages(pages: string[]): string {
  if (pages.length === 1) return pages[0]
  const [first, ...rest] = pages.map(parse)
  const parts = childElements(first.documentElement, 'part')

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
    const clefs = new Map<string, string>() // staff -> clef now
    const clefPerBar: Map<string, string>[] = []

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
        for (const clef of Array.from(attributes.getElementsByTagName('clef'))) {
          const staff = clef.getAttribute('number') ?? '1'
          clefs.set(staff, `${text(clef, 'sign')}${text(clef, 'line') ?? ''}`)
        }
      }
      clefPerBar.push(new Map(clefs))

      const multiRest = Number(measure.getElementsByTagName('multiple-rest')[0]?.textContent)
      if (multiRest > 0) {
        flag(bar, 'multi-rest')
        restBarsLeft = multiRest
      }
      if (restBarsLeft > 0) {
        restBarsLeft -= 1
        return // the bars of a multi-bar rest have no notes to check
      }

      // Add up each voice's notes (chord notes share the first note's time)
      // A <forward> (a gap) without its own voice belongs to the voice before it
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
      const expected = (divisions * 4 * beats) / beatType
      const isEnd = index === 0 || index === measures.length - 1 // pickup bars may be short
      for (const total of voices.values()) {
        if (total === 0) continue
        const tooShort = total < expected - 0.001
        const tooLong = total > expected + 0.001
        if (tooLong || (tooShort && !isEnd)) flag(bar, 'rhythm')
      }
    })

    // The clef most bars use, per staff; bars in another clef are suspect
    const usual = new Map<string, string>()
    for (const staff of new Set(clefPerBar.flatMap((bar) => [...bar.keys()]))) {
      const counts = new Map<string, number>()
      for (const bar of clefPerBar) {
        const clef = bar.get(staff)
        if (clef) counts.set(clef, (counts.get(clef) ?? 0) + 1)
      }
      usual.set(staff, [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0])
    }
    clefPerBar.forEach((bar, index) => {
      for (const [staff, clef] of bar) {
        if (clef !== usual.get(staff)) flag(index + 1, 'clef')
      }
    })
  }

  const unsure = [...reasons.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bar, why]) => ({ bar, reasons: [...why] }))
  return { bars: barCount, unsure }
}
