/**
 * Thumbnails without stealing time from the page you're looking at.
 *
 * Two parts:
 *
 * 1. Page shots. When the main view finishes drawing a page it hands a small
 *    copy of the bitmap here, and that page's thumbnail just paints it — a few
 *    milliseconds instead of a second render of a dense plan sheet.
 *
 * 2. A thumbnail queue. Thumbnails that still have to render themselves go
 *    through here one at a time, and only while no main-view page is drawing.
 *    pdf.js has one worker per document, so before this a dozen thumbnails
 *    queued in front of the page on screen and the first draw took seconds
 *    longer than it needed to.
 *
 * Both sides render with the same annotation mode (FORM_ANNOT_MODE), so pdf.js
 * builds each page's drawing list once and the thumbnail and page share it.
 */
import type { PDFDocumentProxy } from './pdfjs'

/** CSS width of a thumbnail, px (matches .thumb-canvas). */
export const THUMB_CSS_W = 150

export function thumbDpr(): number {
  return Math.min(window.devicePixelRatio || 1, 2)
}

export function thumbKey(srcPage: number, rotation: number, layerVersion: number): string {
  return `${srcPage}|${(((rotation % 360) + 360) % 360)}|${layerVersion}`
}

// ---- page shots ---------------------------------------------------------

const shots = new WeakMap<PDFDocumentProxy, Map<string, HTMLCanvasElement>>()
const listeners = new Set<() => void>()

/** Store a thumbnail-sized copy of a freshly drawn page bitmap. */
export function publishPageShot(doc: PDFDocumentProxy, key: string, src: HTMLCanvasElement): void {
  if (src.width < 1 || src.height < 1) return
  const w = Math.max(1, Math.floor(THUMB_CSS_W * thumbDpr()))
  const h = Math.max(1, Math.round((src.height * w) / src.width))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, w, h)
  let m = shots.get(doc)
  if (!m) shots.set(doc, (m = new Map()))
  m.set(key, c)
  for (const fn of [...listeners]) fn()
}

export function getPageShot(doc: PDFDocumentProxy, key: string): HTMLCanvasElement | undefined {
  return shots.get(doc)?.get(key)
}

export function onPageShot(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ---- main-view activity + thumbnail queue -------------------------------

let mainDraws = 0
/** Gap after the last main draw before thumbnails resume, so the next
 *  page to come into view gets the worker first. */
const IDLE_MS = 200

/** Call when a main-view page starts rasterising; call the result when it ends
 *  (finished, failed or cancelled — calling it twice is harmless). */
export function mainDrawStarted(): () => void {
  mainDraws++
  let done = false
  return () => {
    if (done) return
    done = true
    mainDraws--
    if (mainDraws === 0) schedulePump(IDLE_MS)
  }
}

interface Job {
  run: () => Promise<void>
  cancelled: boolean
}
const queue: Job[] = []
let running = false
let pumpTimer = 0

function schedulePump(ms: number): void {
  if (pumpTimer) window.clearTimeout(pumpTimer)
  pumpTimer = window.setTimeout(() => {
    pumpTimer = 0
    pump()
  }, ms)
}

function pump(): void {
  if (running || mainDraws > 0) return
  let job: Job | undefined
  while ((job = queue.shift()) && job.cancelled) {
    /* skip */
  }
  if (!job) return
  running = true
  job
    .run()
    .catch(() => {})
    .finally(() => {
      running = false
      schedulePump(0)
    })
}

/** Run a thumbnail render when the main view is idle, one at a time. */
export function queueThumb(run: () => Promise<void>): { cancel: () => void } {
  const job: Job = { run, cancelled: false }
  queue.push(job)
  schedulePump(mainDraws > 0 ? IDLE_MS : 0)
  return {
    cancel: () => {
      job.cancelled = true
    }
  }
}
