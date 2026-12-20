import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { TextLayer } from 'pdfjs-dist'
import { StickyNote } from 'lucide-react'
import { rotate, rotateBox, analyze, uncut, type Page, type Analysis, clamp } from './pdf'
import { type Point, type Box, type Mark } from './store'
export type Selection = { text: string; boxes: Box[]; page: number }
export type Tool = Mark['kind'] | 'select' | 'pan' | 'eraser'
export type SheetInfo = { page: Page; r: number; crop: Box; w: number; h: number }
export function dimensions(page: Page, r: number, analysis?: Analysis, crop?: boolean): SheetInfo {
  const box = rotateBox((crop && analysis?.crop) || uncut, r)
  const v = page.getViewport({ scale: 1, rotation: page.rotate + r })
  return { page, r, crop: box, w: v.width * box[2], h: v.height * box[3] }
}
type Props = {
  info: SheetInfo
  height: number
  tool: Tool
  marks: Mark[]
  color: string
  query: string
  inspect: (a: Analysis) => void
  checked: boolean
  auto: boolean
  edit: (marks: Mark[]) => void
  note: (m: Mark) => void
  selection: (s: Selection) => void
  turn: (e: PointerEvent, d: number) => void
  left: boolean
  right: boolean
  blank: boolean
}
export function Sheet({
  info,
  height,
  tool,
  marks,
  color,
  query,
  inspect,
  checked,
  auto,
  edit,
  note,
  selection,
  turn,
  left,
  right,
  blank,
}: Props) {
  const { page, r, w, h } = info,
    n = page.pageNumber
  const layer = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLDivElement>(null)
  const [stroke, draw] = useState<Mark>(),
    [error, fail] = useState(''),
    [loaded, ready] = useState(false)
  const width = (height * w) / h
  const original = page.getViewport({ scale: 1 })
  const scale = height / h
  const pw = original.width * scale,
    ph = original.height * scale
  const items = marks.filter((m) => m.page === n)
  useEffect(() => {
    if (checked) return
    let alive = true
    analyze(page, auto, () => alive)
      .then((a) => {
        if (alive) inspect(a)
      })
      .catch(() => {
        if (alive) fail('Page analysis unavailable')
      })
    return () => {
      alive = false
    }
  }, [page, checked, auto])
  useEffect(() => {
    let alive = true
    const viewport = page.getViewport({ scale })
    const container = layer.current!
    container.style.setProperty('--total-scale-factor', String(scale * page.userUnit))
    const text = new TextLayer({ container, viewport, textContentSource: page.streamTextContent() })
    text
      .render()
      .then(() => {
        if (alive && query)
          for (const span of text.textDivs)
            if (span.textContent?.toLowerCase().includes(query.toLowerCase()))
              span.classList.add('match')
      })
      .catch(() => {})
    return () => {
      alive = false
      text.cancel()
      container.replaceChildren()
    }
  }, [page, scale, query])
  useEffect(() => {
    const canvas = document.createElement('canvas')
    const ratio = Math.min(
      Math.max(devicePixelRatio, 1.65),
      Math.sqrt(6000000 / (pw * ph)),
      7500 / Math.max(pw, ph),
    )
    const viewport = page.getViewport({ scale: scale * ratio })
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const task = page.render({ canvas, viewport })
    let active = true
    task.promise
      .then(() => {
        if (active) {
          surface.current?.replaceChildren(canvas)
          ready(true)
        }
      })
      .catch(() => {
        if (active) fail('Could not render page ' + n)
      })
    return () => {
      active = false
      task.cancel()
    }
  }, [page, scale])
  function position(e: PointerEvent | MouseEvent): Point {
    const bounds = surface.current!.getBoundingClientRect()
    return rotate(
      [
        clamp((e.clientX - bounds.left) / bounds.width, 0, 1),
        clamp((e.clientY - bounds.top) / bounds.height, 0, 1),
      ],
      -r,
    )
  }
  function start(e: PointerEvent) {
    if (e.button !== 0 || !['note', 'pen', 'eraser'].includes(tool)) return
    e.preventDefault()
    e.stopPropagation()
    const m: Mark = {
      id: crypto.randomUUID(),
      page: n,
      kind: tool === 'note' ? 'note' : 'pen',
      color,
      text: '',
      boxes: [],
      points: [position(e)],
    }
    if (tool === 'note') {
      note(m)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    draw(m)
  }
  function finish(e: PointerEvent) {
    if (!stroke) return
    if (tool === 'eraser') {
      const hit = (p: Point) =>
        stroke.points.some((q) => Math.hypot((p[0] - q[0]) * pw, (p[1] - q[1]) * ph) < 15)
      const remains = marks.filter(
        (m) =>
          m.page !== n ||
          (!m.points.some(hit) &&
            !m.boxes.some(([x, y, w, h]) =>
              stroke.points.some(([a, b]) => a >= x && a <= x + w && b >= y && b <= y + h),
            )),
      )
      if (remains.length !== marks.length) edit(remains)
    } else edit([...marks, { ...stroke, points: [...stroke.points, position(e)] }])
    draw(undefined)
  }
  function moveNote(e: PointerEvent, m: Mark) {
    if (tool === 'eraser') return
    e.stopPropagation()
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    let moved = false
    el.onpointermove = (ev) => {
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return
      moved = true
      const [x, y] = position(ev)
      el.style.left = x * 100 + '%'
      el.style.top = y * 100 + '%'
    }
    el.onpointerup = (ev) => {
      el.onpointermove = null
      el.onpointerup = null
      if (moved) edit(marks.map((item) => (item === m ? { ...m, points: [position(ev)] } : item)))
      else note(m)
    }
  }
  useEffect(() => {
    function read() {
      const sel = window.getSelection()
      if (
        !sel ||
        sel.isCollapsed ||
        !sel.rangeCount ||
        !layer.current?.contains(sel.anchorNode) ||
        !layer.current.contains(sel.focusNode)
      )
        return
      const bounds = surface.current!.getBoundingClientRect()
      const boxes: Box[] = []
      const range = sel.getRangeAt(0)
      for (const rect of range.getClientRects()) {
        if (rect.width < 1 || rect.height < 1) continue
        const box = rotateBox(
          [
            (rect.left - bounds.left) / bounds.width,
            (rect.top - bounds.top) / bounds.height,
            rect.width / bounds.width,
            rect.height / bounds.height,
          ],
          -r,
        )
        if (!boxes.some((b) => b.every((v, i) => Math.abs(v - box[i]) < 0.0005))) boxes.push(box)
      }
      if (boxes.length && sel.toString().trim())
        selection({ text: sel.toString().trim(), page: n, boxes })
    }
    let timer: number
    const delayed = () => {
      clearTimeout(timer)
      timer = window.setTimeout(read, 220)
    }
    document.addEventListener('pointerup', delayed)
    document.addEventListener('selectionchange', delayed)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerup', delayed)
      document.removeEventListener('selectionchange', delayed)
    }
  }, [n, r, selection])
  const ink = stroke && tool === 'pen' ? [...items, stroke] : items
  return (
    <div
      className={'sheet ' + (left ? 'first ' : '') + (right ? 'last ' : '')}
      style={{ height, width }}
      data-page={n}
      data-rotation={r}
    >
      <div
        className={'paper tool-' + tool}
        style={{ width: pw, height: ph, transform: 'translate(-50%,-50%) rotate(' + r + 'deg)' }}
        onPointerDown={start}
        onPointerMove={(e) => {
          if (stroke) draw({ ...stroke, points: [...stroke.points, position(e)] })
        }}
        onPointerUp={finish}
        onPointerCancel={() => draw(undefined)}
      >
        <div className="surface" ref={surface} />
        <div className="textLayer" ref={layer} />
        <svg className="ink" viewBox="0 0 1000 1000" preserveAspectRatio="none">
          {ink.map((m) => (
            <g key={m.id} fill={m.color} data-mark={m.kind}>
              {m.kind === 'pen' ? (
                <polyline
                  fill="none"
                  stroke={m.color}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="3.5"
                  points={m.points.map(([x, y]) => x * 1000 + ',' + y * 1000).join(' ')}
                />
              ) : (
                m.boxes.map(([x, y, w, h], i) =>
                  m.kind === 'highlight' ? (
                    <rect
                      key={i}
                      x={x * 1000}
                      y={y * 1000}
                      width={w * 1000}
                      height={h * 1000}
                      opacity=".47"
                    />
                  ) : (
                    <rect
                      key={i}
                      x={x * 1000}
                      y={(y + h * (m.kind === 'underline' ? 0.91 : 0.5)) * 1000}
                      width={w * 1000}
                      height={2}
                    />
                  ),
                )
              )}
            </g>
          ))}
        </svg>
        {items
          .filter((m) => m.kind === 'note')
          .map((m) => (
            <button
              title={m.text}
              aria-label={'Note: ' + m.text}
              key={m.id}
              className="pin"
              onPointerDown={(e) => moveNote(e, m)}
              onClick={(e) => {
                if (!e.detail) note(m)
              }}
              style={{
                left: m.points[0][0] * 100 + '%',
                top: m.points[0][1] * 100 + '%',
                background: m.color,
                transform: 'translate(-50%,-50%) rotate(' + -r + 'deg)',
              }}
            >
              <StickyNote size={18} />
            </button>
          ))}
      </div>
      {(!loaded || error || blank) && (
        <small className="page-message">{error || (!loaded ? 'Rendering…' : 'Blank page')}</small>
      )}
      {tool === 'select' &&
        [left ? -1 : 0, right ? 1 : 0]
          .filter(Boolean)
          .map((d) => (
            <button
              className={'edge ' + (d < 0 ? 'back' : 'next')}
              key={d}
              aria-label={d < 0 ? 'Turn back' : 'Turn forward'}
              onPointerDown={(e) => turn(e, d)}
            />
          ))}
    </div>
  )
}
