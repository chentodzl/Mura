// The player's own pages on the review screen, with the bars Murora is unsure about
// marked where they sit on the page (from homr's note positions, so roughly).

import { useLayoutEffect, useRef, useState } from 'react'
import { boxOnPage, type PageBox } from './pageBoxes'
import type { BarMark } from './ReviewSheet'

type Props = {
  pages: { url: string }[]
  boxes: PageBox[]
  marks: Map<number, BarMark>
  selectedBars: number[]
  onBarTap: (bar: number) => void
}

export function OriginalPages({ pages, boxes, marks, selectedBars, onBarTap }: Props) {
  // Each image's own size, to place the boxes once it has loaded
  const [sizes, setSizes] = useState<Record<number, { width: number; height: number }>>({})

  // Keep the selected bar on screen, above the panel at the bottom: straight away when
  // this view opens (so switching views doesn't land at the top of the page), then
  // gliding when another bar is picked
  const first = selectedBars[0]
  const selectedRef = useRef<HTMLButtonElement>(null)
  const scrolledBefore = useRef(false)
  useLayoutEffect(() => {
    const box = selectedRef.current?.getBoundingClientRect()
    if (!box) return
    if (box.top < 80 || box.bottom > window.innerHeight * 0.55) {
      window.scrollTo({
        top: window.scrollY + box.top - window.innerHeight * 0.2,
        behavior: scrolledBefore.current ? 'smooth' : 'auto',
      })
    }
    scrolledBefore.current = true
  }, [first, sizes])

  return (
    <div className="review-original">
      {pages.map((page, index) => {
        const size = sizes[index]
        return (
          <figure key={page.url} className="review-page">
            {pages.length > 1 && <figcaption className="sheet-page-label"><span>Page {index + 1}</span></figcaption>}
            <div className="review-page-image">
              <img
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
