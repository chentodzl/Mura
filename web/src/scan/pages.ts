// Turns a picked PDF or photo into page images for the scanner.
//
// - A PDF becomes one image per page, drawn at print quality (300 DPI).
// - A photo is turned upright (phones store a rotation flag), and re-saved as JPEG.
//   This also converts iPhone HEIC photos, where the browser can open them (Safari).
// Both are capped at MAX_SIDE pixels: big enough for small notes, and bigger
// images only make uploads and scanning slower.

export const MAX_SIDE = 3500
export const PDF_DPI = 300
const JPEG_QUALITY = 0.92

export type PageSource = 'pdf' | 'photo'

export type PreparedPage = {
  id: string
  source: PageSource
  image: Blob
}

export class PageError extends Error {
  readonly kind: 'unreadable-photo' | 'unreadable-pdf'
  constructor(kind: 'unreadable-photo' | 'unreadable-pdf') {
    super(kind)
    this.kind = kind
  }
}

let nextId = 0
function newId() {
  nextId += 1
  return `page-${nextId}`
}

export function isPdf(file: File) {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf'
}

/** Zoom for drawing a PDF page: print quality, but never past maxSide pixels. */
export function pdfScale(widthPt: number, heightPt: number, maxSide = MAX_SIDE) {
  return Math.min(PDF_DPI / 72, maxSide / Math.max(widthPt, heightPt))
}

/** Shrinks (never enlarges) a size so its longer side is at most maxSide. */
export function fitWithin(width: number, height: number, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('could not save page'))),
      'image/jpeg',
      JPEG_QUALITY,
    )
  })
}

function whiteCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('no canvas')
  // White under everything: transparent PDFs and PNGs would otherwise turn black in JPEG
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  return { canvas, context }
}

async function photoPage(file: File): Promise<PreparedPage> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PageError('unreadable-photo')
  }
  try {
    const size = fitWithin(bitmap.width, bitmap.height)
    const { canvas, context } = whiteCanvas(size.width, size.height)
    context.drawImage(bitmap, 0, 0, size.width, size.height)
    return { id: newId(), source: 'photo', image: await canvasToJpeg(canvas) }
  } finally {
    bitmap.close()
  }
}

async function pdfPages(file: File): Promise<PreparedPage[]> {
  // pdf.js is large, so it only loads when someone opens a PDF
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  let doc
  try {
    doc = await loading.promise
  } catch {
    await loading.destroy()
    throw new PageError('unreadable-pdf')
  }
  try {
    const pages: PreparedPage[] = []
    for (let number = 1; number <= doc.numPages; number += 1) {
      const page = await doc.getPage(number)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: pdfScale(size.width, size.height) })
      const { canvas, context } = whiteCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
      await page.render({ canvas, canvasContext: context, viewport }).promise
      pages.push({ id: newId(), source: 'pdf', image: await canvasToJpeg(canvas) })
      page.cleanup()
    }
    return pages
  } finally {
    await loading.destroy()
  }
}

/** The pages in a picked file, ready to show and scan. */
export function preparePages(file: File): Promise<PreparedPage[]> {
  return isPdf(file) ? pdfPages(file) : photoPage(file).then((page) => [page])
}
