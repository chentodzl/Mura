// OSMD draws each page of the original sheet into its own box with these ids
const PAGE_SELECTOR = ':scope > [id^="osmdCanvasPage"]'
const LABEL_CLASS = 'sheet-page-label'

// Puts a "Page 1", "Page 2"… divider above each page of the original sheet, so
// players can find "the top of page 2" like on paper. A one-page sheet gets none.
// The labels sit beside OSMD's page boxes, not inside them, so they don't shift
// anything OSMD places on its drawing. Safe to call again after every redraw.
export function labelPages(container: HTMLElement): void {
  container.querySelectorAll(`:scope > .${LABEL_CLASS}`).forEach((label) => label.remove())

  const pages = container.querySelectorAll(PAGE_SELECTOR)
  if (pages.length < 2) return

  pages.forEach((page, index) => {
    const label = document.createElement('div')
    label.className = LABEL_CLASS
    const text = document.createElement('span')
    text.textContent = `Page ${index + 1}`
    label.append(text)
    page.before(label)
  })
}
