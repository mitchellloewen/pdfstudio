import { useEffect, useRef, useState } from 'react'
import { log, SLOW_THUMB_MS } from '../log'
import { FORM_ANNOT_MODE, type PDFDocumentProxy, type PDFPageProxy } from '../pdf/pdfjs'
import { getPageShot, onPageShot, queueThumb, THUMB_CSS_W, thumbDpr, thumbKey } from '../pdf/thumbs'
import type { PageLeaf } from '../pdf/types'

interface Props {
  pdfDoc: PDFDocumentProxy
  leaves: PageLeaf[]
  selected: string[]
  currentPage: number
  setSelected: (ids: string[]) => void
  onRotate: (leafIds: string[], dir: 1 | -1) => void
  onDelete: (leafIds: string[]) => void
  onDuplicate: (leafIds: string[]) => void
  onExtract: () => void
  onReorder: (fromId: string, toId: string) => void
  onJump: (leafId: string) => void
  onCollapse: () => void
  layerConfig?: unknown
  layerVersion: number
  /** Don't rasterise yet — the app is preparing a lighter render copy. */
  holdRender?: boolean
}

function Thumb({
  pdfDoc,
  leaf,
  n,
  layerConfig,
  layerVersion,
  holdRender
}: {
  pdfDoc: PDFDocumentProxy
  leaf: PageLeaf
  n: number
  layerConfig?: unknown
  layerVersion: number
  holdRender?: boolean
}): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const holderRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(n <= 12)

  // Lazy-render thumbnails so opening a 300-page set doesn't rasterise all of
  // them up front.
  useEffect(() => {
    const el = holderRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setVisible(true)
      },
      { rootMargin: '600px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || holdRender) return
    const key = thumbKey(leaf.srcPage, leaf.rotation, layerVersion)
    // The main view already drew this page: shrink its bitmap, no render.
    const paintShot = (): boolean => {
      const shot = getPageShot(pdfDoc, key)
      const canvas = canvasRef.current
      if (!shot || !canvas) return false
      canvas.width = shot.width
      canvas.height = shot.height
      canvas.style.width = `${Math.floor(shot.width / thumbDpr())}px`
      canvas.getContext('2d')!.drawImage(shot, 0, 0)
      return true
    }
    if (paintShot()) return
    let cancelled = false
    let task: ReturnType<PDFPageProxy['render']> | null = null
    const stop = (): void => {
      cancelled = true
      queued.cancel()
      task?.cancel()
      unlisten()
    }
    const unlisten = onPageShot(() => {
      if (!cancelled && paintShot()) stop()
    })
    // Otherwise wait for the main view to go quiet, then render it ourselves.
    const queued = queueThumb(async () => {
      if (cancelled) return
      const page = await pdfDoc.getPage(leaf.srcPage)
      const canvas = canvasRef.current
      if (cancelled || !canvas) return
      const rot = (page.rotate + leaf.rotation) % 360
      const base = page.getViewport({ scale: 1, rotation: rot })
      const dpr = thumbDpr()
      const scale = (THUMB_CSS_W * dpr) / base.width
      const vp = page.getViewport({ scale, rotation: rot })
      // Draw offscreen so a cancelled render never leaves a half-painted thumb.
      const off = document.createElement('canvas')
      off.width = Math.max(1, Math.floor(vp.width))
      off.height = Math.max(1, Math.floor(vp.height))
      const ctx = off.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, off.width, off.height)
      task = page.render({
        canvasContext: ctx,
        viewport: vp,
        // same mode as the main view, so pdf.js shares one drawing list
        annotationMode: FORM_ANNOT_MODE,
        optionalContentConfigPromise: layerConfig ? Promise.resolve(layerConfig as never) : undefined
      })
      const t0 = performance.now()
      await task.promise
      const ms = performance.now() - t0
      if (ms >= SLOW_THUMB_MS) log(`slow thumbnail: page ${leaf.srcPage} took ${Math.round(ms)} ms`)
      if (cancelled) return
      unlisten()
      canvas.width = off.width
      canvas.height = off.height
      canvas.style.width = `${Math.floor(vp.width / dpr)}px`
      canvas.getContext('2d')!.drawImage(off, 0, 0)
      off.width = 0
      off.height = 0
    })
    return stop
  }, [pdfDoc, leaf.srcPage, leaf.rotation, visible, layerConfig, layerVersion, holdRender])
  return (
    <div ref={holderRef} className="thumb-holder">
      <canvas ref={canvasRef} className="thumb-canvas" title={`Page ${n}`} />
    </div>
  )
}

export default function ThumbnailSidebar(props: Props): JSX.Element {
  const { pdfDoc, leaves, selected, currentPage, setSelected, onJump } = props
  const [dragId, setDragId] = useState<string | null>(null)
  const lastClickRef = useRef<number>(-1)

  const clickThumb = (id: string, i: number, e: React.MouseEvent): void => {
    if (e.shiftKey && lastClickRef.current >= 0) {
      const a = Math.min(lastClickRef.current, i)
      const b = Math.max(lastClickRef.current, i)
      setSelected(leaves.slice(a, b + 1).map((l) => l.id))
    } else if (e.ctrlKey || e.metaKey) {
      setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
      lastClickRef.current = i
    } else {
      setSelected([id])
      lastClickRef.current = i
      onJump(id) // single click navigates to the page
    }
  }

  const multi = selected.length > 0

  return (
    <div className="thumbs">
      <div className="thumbs-head">
        <div className="thumbs-title">
          <span>Pages</span>
          <button className="collapse-btn" title="Hide pages panel" onClick={props.onCollapse}>
            «
          </button>
        </div>
        <span className="hint">Click to go · Ctrl / Shift-click to multi-select · drag to reorder</span>
        {multi && (
          <div className="thumbs-ops">
            <span className="sel-count">{selected.length} selected</span>
            <button title="Rotate selected left" onClick={() => props.onRotate(selected, -1)}>↺</button>
            <button title="Rotate selected right" onClick={() => props.onRotate(selected, 1)}>↻</button>
            <button title="Duplicate selected pages" onClick={() => props.onDuplicate(selected)}>⧉</button>
            <button title="Extract selected pages to a new PDF" onClick={props.onExtract}>⎘</button>
            <button className="del" title="Delete selected pages" onClick={() => props.onDelete(selected)}>🗑</button>
          </div>
        )}
      </div>
      <div className="thumbs-list">
        {leaves.map((leaf, i) => (
          <div
            key={leaf.id}
            className={`thumb ${selected.includes(leaf.id) ? 'sel' : ''} ${currentPage === i + 1 ? 'current' : ''} ${dragId === leaf.id ? 'dragging' : ''}`}
            draggable
            onDragStart={() => setDragId(leaf.id)}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId && dragId !== leaf.id) props.onReorder(dragId, leaf.id)
              setDragId(null)
            }}
            onClick={(e) => clickThumb(leaf.id, i, e)}
            onDoubleClick={() => props.onJump(leaf.id)}
          >
            <div className="thumb-inner">
              <Thumb pdfDoc={pdfDoc} leaf={leaf} n={i + 1} layerConfig={props.layerConfig} layerVersion={props.layerVersion} holdRender={props.holdRender} />
            </div>
            <div className="thumb-bar">
              <span className="pn">{i + 1}</span>
              <div className="thumb-actions">
                <button title="Rotate left" onClick={(e) => { e.stopPropagation(); props.onRotate([leaf.id], -1) }}>↺</button>
                <button title="Rotate right" onClick={(e) => { e.stopPropagation(); props.onRotate([leaf.id], 1) }}>↻</button>
                <button title="Delete page" className="del" onClick={(e) => { e.stopPropagation(); props.onDelete([leaf.id]) }}>🗑</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
