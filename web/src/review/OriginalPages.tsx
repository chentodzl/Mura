// The player's own pages on the review screen, with the bars Murora is unsure about
// marked where they sit on the page (from homr's note positions, so roughly).

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { boxOnPage, type PageBox } from './pageBoxes'
import type { BarMark } from './ReviewSheet'
import { scrollToAnchor, topBar, type Anchor, type BarPlace, type TopBarReader } from './viewAnchor'

type Props = {
  pages: { url: string }[]
  boxes: PageBox[]
  marks: Map<number, BarMark>
  selectedBars: number[]
  onBarTap: (bar: number) => void
  landOn?: Anchor | null // the bar that was at the top of the scanned music, to open at
  topBarRef?: TopBarReader // filled in so the review screen can ask which bar is at the top
}

export function OriginalPages({ pages, boxes, marks, selectedBars, onBarTap, landOn, topBarRef }: Props) {
  // Each image's own size, to place the boxes once it has loaded
  const [sizes, setSizes] = useState<Record<number, { width: number; height: number }>>({})
  const loaded = Object.keys(sizes).length === pages.length
  const imageRefs = useRef<(HTMLImageElement | null)[]>([])

  // Where every bar with a box sits on screen right now
  function places(): BarPlace[] {
    return boxes.flatMap((box) => {
      const image = imageRefs.current[box.page]
      const size = sizes[box.page]
      if (!image || !size) return []
      const rect = image.getBoundingClientRect()
      const place = boxOnPage(box, size.width, size.height)
      const top = rect.top + place.top * rect.height
      return [{ bar: box.bar, top, bottom: top + place.height * rect.height }]
    })
  }

  useEffect(() => {
    if (!topBarRef) return
    topBarRef.current = () => topBar(places())
    return () => {
      topBarRef.current = null
    }
  })

  // Open where the player was in the scanned music, once the pages have their size
  const landed = useRef(false)
  useLayoutEffect(() => {
    if (!loaded || landed.current) return
    landed.current = true
    const by = landOn ? scrollToAnchor(landOn, places()) : null
    if (by) window.scrollBy(0, by)
    // Only once, when the pages first have their size
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])

  // Glide to a bar picked here, if it's not already on screen above the panel
  const first = selectedBars[0]
  const selectedRef = useRef<HTMLButtonElement>(null)
  const lastFirst = useRef(first)
  useLayoutEffect(() => {
    if (lastFirst.current === first) return
    lastFirst.current = first
    const box = selectedRef.current?.getBoundingClientRect()
    if (!box) return
    if (box.top < 80 || box.bottom > window.innerHeight * 0.55) {
      window.scrollTo({ top: window.scrollY + box.top - window.innerHeight * 0.2, behavior: 'smooth' })
    }
  }, [first])

  return (
    <div className="review-original">
      {pages.map((page, index) => {
        const size = sizes[index]
        return (
          <figure key={page.url} className="review-page">
            {pages.length > 1 && <figcaption className="sheet-page-label"><span>Page {index + 1}</span></figcaption>}
            <div className="review-page-image">
              <img
                ref={(image) => {
                  imageRefs.current[index] = image
                }}
                src={page.url}
                alt={`Page ${index + 1} of your music`}
                onLoad={(event) => {
                  const image = event.currentTarget
                  setSizes((all) => ({ ...all, [index]: { width: image.naturalWidth, height: image.naturalHeight } }))
                }}
              />
              {size &&
                boxes
                  .filter((box) => box.page === index && (marks.get(box.bar) === 'unsure' || selectedBars.includes(box.bar)))
                  .map((box) => {
                    const place = boxOnPage(box, size.width, size.height)
                    const selected = selectedBars.includes(box.bar)
                    return (
                      <button
                        type="button"
                        key={box.bar}
                        ref={box.bar === first ? selectedRef : undefined}
                        aria-label={`Bar ${box.bar}`}
                        className={`review-page-box${marks.get(box.bar) === 'unsure' ? ' is-unsure' : ''}${selected ? ' is-selected' : ''}`}
                        style={{
                          left: `${place.left * 100}%`,
                          top: `${place.top * 100}%`,
                          width: `${place.width * 100}%`,
                          height: `${place.height * 100}%`,
                        }}
                        onClick={() => onBarTap(box.bar)}
                      />
                    )
                  })}
            </div>
          </figure>
        )
      })}
    </div>
  )
}
