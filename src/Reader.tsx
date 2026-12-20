import { useEffect, useState, useRef, useCallback, type PointerEvent } from 'react'
import {
  ArrowLeft,
  PanelLeft,
  PanelRight,
  Bookmark,
  Search,
  Settings2,
  Maximize,
  Minimize,
  Scan,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  PenTool,
  Highlighter,
  Underline,
  Strikethrough,
  StickyNote,
  Eraser,
  Undo2,
  Redo2,
  MousePointer2,
  Hand,
  ZoomIn,
  ZoomOut,
  RotateCw,
  BookOpen,
  File,
  Download,
  Volume2,
  Square,
  MoveHorizontal,
  Expand,
  BookA,
  X,
  Trash2,
  MoreHorizontal,
} from 'lucide-react'
import {
  db,
  type Book,
  type Mark,
  type Settings,
  source,
  errorText,
  track,
  duration,
  protectedCover,
} from './store'
import { type Doc, type Page, type Analysis, loadPDF, norm, pageText, clamp } from './pdf'
import { Sheet, type Tool, type Selection, dimensions } from './Sheet'
import { rustle, turnAnimation } from './turn'
import { Icon, Modal, usePDFPassword } from './ui'
import Panels, { type Panel } from './Panels'
import './reader.css'
type Props = Settings & { book: Book; close: () => void; notify: (s: string) => void }
export default function Reader(props: Props) {
  const { askPassword, passwordDialog } = usePDFPassword()
  const [loaded, ready] = useState<{ doc: Doc; encrypted: boolean }>(),
    [error, fail] = useState('')
  useEffect(() => {
    let alive = true,
      doc: Doc | undefined
    source(props.book.id)
      .then((file) => loadPDF(file, askPassword))
      .then((result) => {
        doc = result.doc
        if (!alive) {
          void doc.destroy()
          return
        }
        if (doc.numPages !== props.book.pages) {
          void doc.destroy()
          doc = undefined
          throw Error('The PDF does not match this library entry.')
        }
        ready(result)
        db.books
          .update(props.book.id, {
            opened: Date.now(),
            ...(result.encrypted && { cover: protectedCover }),
          })
          .catch(() => props.notify('Could not update this library entry.'))
      })
      .catch((e) => fail(errorText(e)))
    return () => {
      alive = false
      void doc?.destroy()
    }
  }, [])
  return loaded ? (
    <Desk {...props} doc={loaded.doc} encrypted={loaded.encrypted} />
  ) : (
    <div className="loading">
      {passwordDialog}
      {error || 'Opening book…'}
      <button className="primary" onClick={props.close}>
        Back to library
      </button>
    </div>
  )
}
const palette = ['#ffda4c', '#7bdca9', '#ff89af', '#84c9ff', '#d2a2ff', '#ef6147', '#213c50']
const instruments = [
  ['select', 'Select text', MousePointer2],
  ['pan', 'Pan', Hand],
  ['highlight', 'Highlight', Highlighter],
  ['underline', 'Underline', Underline],
  ['strike', 'Strikethrough', Strikethrough],
  ['note', 'Sticky note', StickyNote],
  ['pen', 'Draw', PenTool],
  ['eraser', 'Eraser', Eraser],
] as const
function Desk({
  book: initial,
  prefs,
  set,
  close,
  notify,
  doc,
  encrypted,
}: Props & { doc: Doc; encrypted: boolean }) {
  const latest = useRef(initial),
    speechRun = useRef(0)
  const [book, display] = useState(initial)
  const update = useCallback((edits: Partial<Book>) => {
    latest.current = { ...latest.current, ...edits }
    display(latest.current)
    db.books
      .update(initial.id, edits)
      .catch(() => notify('Could not save changes. Check available storage.'))
  }, [])
  const [pageList, pages] = useState<Page[]>([]),
    [analysis, record] = useState<Record<number, Analysis>>({})
  const [tool, choose] = useState<Tool>('select'),
    [color, paint] = useState(palette[0]),
    [colors, toggleColors] = useState(false)
  const [panel, side] = useState<Panel>(),
    [zoom, magnify] = useState(1),
    [wide, fitWidth] = useState(false)
  const [focus, concentrate] = useState(false),
    [hidden, hide] = useState(false),
    [collapsed, collapse] = useState(false),
    [more, expand] = useState(false)
  const [query, search] = useState(''),
    [jump, type] = useState(String(initial.page)),
    [sel, select] = useState<Selection>(),
    [note, write] = useState<Mark>()
  const [message, show] = useState(''),
    [definition, define] = useState(''),
    [speaking, talk] = useState(false)
  const [elapsed, tick] = useState(0),
    [full, fullscreen] = useState(false)
  const history = useRef<{ past: Mark[][]; future: Mark[][] }>({ past: [], future: [] })
  const stage = useRef<HTMLDivElement>(null),
    timer = useRef(0),
    locked = useRef(0),
    lastActive = useRef(Date.now())
  const [size, resize] = useState({ w: innerWidth, h: innerHeight })
  const [override, force] = useState<boolean>()
  const spread = override ?? (prefs.spread && size.w >= 760)
  const n = book.page
  const first = spread && n > 1 ? n - (n % 2) : n
  const pair = spread && first > 1 && first < book.pages
  const end = first + Number(pair)
  const prev = spread ? Math.max(1, first - 2) : n - 1,
    next = end + 1
  const showPanel = (value?: Panel) => {
    side(panel === value ? undefined : value)
    expand(false)
    toggleColors(false)
    hide(false)
  }
  const visible =
    !focus && (!hidden || !!panel || !!sel || tool !== 'select' || more || colors || speaking)
  function activity() {
    lastActive.current = Date.now()
    hide(false)
    clearTimeout(timer.current)
    if (prefs.hide) timer.current = window.setTimeout(() => hide(true), 5200)
  }
  useEffect(() => {
    activity()
    return () => clearTimeout(timer.current)
  }, [prefs.hide, n, panel])
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      resize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    )
    observer.observe(stage.current!)
    const change = () => fullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', change)
    return () => {
      observer.disconnect()
      document.removeEventListener('fullscreenchange', change)
    }
  }, [])
  useEffect(() => {
    let last = Date.now(),
      seconds = 0
    function flush() {
      const now = Date.now()
      if (!document.hidden && now - lastActive.current < 180000)
        seconds += Math.min(10, (now - last) / 1000)
      last = now
      const whole = Math.floor(seconds)
      if (whole > 0) {
        seconds -= whole
        track(initial.id, whole).catch(() => {})
        tick((v) => v + whole)
      }
    }
    const id = setInterval(flush, 5000)
    window.addEventListener('pagehide', flush)
    return () => {
      flush()
      clearInterval(id)
      window.removeEventListener('pagehide', flush)
      speechRun.current++
      window.speechSynthesis?.cancel()
      if (document.fullscreenElement) void document.exitFullscreen()
    }
  }, [])
  useEffect(() => {
    let live = true
    Promise.all([doc.getPage(first), ...(pair ? [doc.getPage(first + 1)] : [])])
      .then((result) => {
        if (!live) return
        pages(result)
        for (const nearby of [first - 1, end + 1])
          if (nearby > 0 && nearby <= book.pages) doc.getPage(nearby).catch(() => {})
      })
      .catch((e) => notify(errorText(e)))
    return () => {
      live = false
    }
  }, [first, pair])
  useEffect(() => {
    return () => {
      for (const page of pageList) page.cleanup()
    }
  }, [pageList])
  useEffect(() => {
    record({})
  }, [prefs.auto])
  useEffect(() => {
    type(String(n))
    stage.current?.scrollTo(0, 0)
  }, [n])
  const infos = pageList.map((p) =>
    dimensions(p, book.rot[p.pageNumber] || 0, analysis[p.pageNumber], prefs.crop),
  )
  const aspect = infos.reduce((sum, p) => sum + p.w / p.h, 0) || 1
  const margin = focus ? 20 : size.w < 650 ? 22 : 108
  const freeWidth = Math.max(100, size.w - margin)
  const freeHeight = Math.max(100, size.h - (focus ? 24 : size.w < 650 ? 205 : 214))
  const height = (wide ? freeWidth / aspect : Math.min(freeHeight, freeWidth / aspect)) * zoom
  const canPan = wide || zoom > 1
  function rotatePages(numbers: number[], deg: number) {
    const rot = { ...latest.current.rot }
    for (const i of numbers) rot[i] = deg ? norm((rot[i] || 0) + deg) : 0
    update({ rot })
  }
  function analyzePage(num: number, a: Analysis) {
    record((prev) => ({ ...prev, [num]: a }))
    if (a.rotation && latest.current.rot[num] === undefined) {
      rotatePages([num], a.rotation)
      notify('Corrected orientation on page ' + num)
    }
  }
  function edit(marks: Mark[]) {
    history.current.past = [...history.current.past.slice(-59), latest.current.marks]
    history.current.future = []
    update({ marks })
  }
  function undo(back = true) {
    const h = history.current
    const marks = (back ? h.past : h.future).pop()
    if (!marks) return
    const other = back ? h.future : h.past
    other.push(latest.current.marks)
    update({ marks })
  }
  const remove = (m: Mark) => edit(latest.current.marks.filter((item) => item.id !== m.id))
  function bookmark(num: number) {
    update({
      bookmarks: book.bookmarks.includes(num)
        ? book.bookmarks.filter((i) => i !== num)
        : [...book.bookmarks, num].sort((a, b) => a - b),
    })
  }
  function deselect() {
    select(undefined)
    window.getSelection()?.removeAllRanges()
  }
  function mark(s: Selection, kind: 'highlight' | 'strike' | 'underline') {
    edit([...latest.current.marks, { ...s, id: crypto.randomUUID(), points: [], kind, color }])
    deselect()
  }
  const selection = useCallback(
    (s: Selection) => {
      if (tool === 'highlight' || tool === 'strike' || tool === 'underline') mark(s, tool)
      else select(s)
    },
    [color, tool],
  )
  function instrument(v: Tool) {
    if (sel && ['highlight', 'strike', 'underline'].includes(v)) {
      mark(sel, v as 'highlight')
      return
    }
    choose(v === tool ? 'select' : v)
    toggleColors(false)
    deselect()
    if (v === 'pen' && color === palette[0]) paint(palette[5])
  }
  const dictionary = useRef<Worker | undefined>(undefined)
  useEffect(() => () => dictionary.current?.terminate(), [])
  function lookup() {
    const word = sel?.text.toLowerCase().match(/[a-z]+(?:[-'][a-z]+)*/)?.[0]
    if (!word) {
      notify('Select an English word.')
      return
    }
    const worker = (dictionary.current ??= new Worker(
      new URL('./dictionary.worker.ts', import.meta.url),
      { type: 'module' },
    ))
    define('Looking up “' + word + '”…')
    worker.onmessage = (e) => define(word + ' — ' + e.data)
    worker.postMessage(word)
  }
  function stop() {
    speechRun.current++
    window.speechSynthesis?.cancel()
    talk(false)
  }
  async function speak() {
    if (speaking) {
      stop()
      return
    }
    const voices = speechSynthesis.getVoices().filter((v) => v.localService)
    const voice = voices.find((v) => v.voiceURI === prefs.voice) || voices[0]
    if (!voice) {
      notify('Install a local voice to read aloud.')
      return
    }
    const run = ++speechRun.current
    const text = await pageText(doc, n)
    if (speechRun.current !== run) return
    if (!text) {
      notify('No readable text on this page.')
      return
    }
    const lines = text.match(/.{1,180}(?:\s|$)|.{1,180}/g) || []
    talk(true)
    function read() {
      const line = lines.shift()
      if (!line) {
        talk(false)
        return
      }
      const s = new SpeechSynthesisUtterance(line)
      s.voice = voice
      s.lang = voice.lang
      s.onend = () => {
        if (speechRun.current === run && latest.current.page === n) read()
      }
      s.onerror = () => talk(false)
      speechSynthesis.speak(s)
    }
    read()
  }
  function go(value: number, turn = false) {
    const page = clamp(Math.round(value) || 1, 1, book.pages)
    type(String(page))
    if (page !== n) {
      stop()
      deselect()
      update({ page, turns: book.turns + (turn ? 1 : 0) })
    }
    if (size.w < 800 && panel) side(undefined)
  }
  function flip(d: number, animation?: ReturnType<typeof turnAnimation>) {
    const target = d > 0 ? next : prev
    if (target < 1 || target > book.pages || target === n || Date.now() < locked.current) {
      animation?.finish(false)
      return
    }
    const effect = animation || (!prefs.flat && !canPan && turnAnimation(d, pair, prefs.speed))
    if (effect) {
      effect.finish(true)
      locked.current = Date.now() + prefs.speed * 0.75
    }
    if (prefs.sound) rustle()
    go(target, true)
  }
  function dragTurn(e: PointerEvent, d: number) {
    e.stopPropagation()
    e.preventDefault()
    if (Date.now() < locked.current || (d > 0 ? next > book.pages : first === 1)) return
    const edge = e.currentTarget as HTMLElement
    edge.setPointerCapture(e.pointerId)
    const width = edge.parentElement!.clientWidth
    let motion: ReturnType<typeof turnAnimation>,
      amount = 0
    edge.onpointermove = (ev) => {
      amount = (e.clientX - ev.clientX) * d
      if (amount < 4 && !motion) return
      if (!prefs.flat && !canPan) motion ??= turnAnimation(d, pair, prefs.speed)
      motion?.paint(
        clamp((amount / width) * 0.7, 0, 0.79),
        clamp((ev.clientY - e.clientY) / width, -0.4, 0.4),
      )
    }
    edge.onpointercancel = () => motion?.finish(false)
    edge.onpointerup = () => {
      edge.onpointerup = edge.onpointermove = edge.onpointercancel = null
      if (Math.abs(amount) < 6 || amount > width * 0.11) flip(d, motion)
      else motion?.finish(false)
    }
  }
  function zoomTo(value: number) {
    magnify(clamp(value, 0.5, 4))
  }
  const pointers = useRef(new Map<number, { x: number; y: number }>()),
    pinch = useRef(0)
  const down = useRef({ x: 0, y: 0, left: 0, top: 0, pan: false, scale: 1 })
  function pointerDown(e: PointerEvent) {
    const el = stage.current!
    const touched = Number((e.target as Element).closest<HTMLElement>('.sheet')?.dataset.page)
    if (pair && touched && touched !== n && zoom === 1 && !wide) update({ page: touched })
    if ((e.target as Element).closest('button') || ['pen', 'note', 'eraser'].includes(tool)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = pointers.current.values()
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y)
      down.current.scale = zoom
      return
    }
    const pan =
      tool === 'pan' ||
      (canPan && (e.pointerType !== 'mouse' || !(e.target as Element).closest('.textLayer span')))
    down.current = {
      x: e.clientX,
      y: e.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      pan,
      scale: zoom,
    }
    if (pan) el.setPointerCapture(e.pointerId)
  }
  function pointerMove(e: PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    const el = stage.current!,
      origin = down.current
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = pointers.current.values()
      zoomTo((origin.scale * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current)
    } else if (origin.pan)
      el.scrollTo(origin.left + origin.x - e.clientX, origin.top + origin.y - e.clientY)
  }
  function pointerUp(e: PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return
    const dx = e.clientX - down.current.x,
      dy = e.clientY - down.current.y
    if (
      !pinch.current &&
      !down.current.pan &&
      e.pointerType !== 'mouse' &&
      tool === 'select' &&
      Math.abs(dx) > 55 &&
      Math.abs(dx) > Math.abs(dy) * 1.4 &&
      window.getSelection()?.isCollapsed
    )
      flip(dx < 0 ? 1 : -1)
    if (!pointers.current.size) pinch.current = 0
  }
  useEffect(() => {
    const el = stage.current!
    function wheel(e: WheelEvent) {
      if (wide && !e.ctrlKey && Math.abs(e.deltaY) > 0) return
      e.preventDefault()
      magnify((v) => clamp(v * Math.exp(-e.deltaY * 0.0017), 0.5, 4))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [wide])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.target as Element)?.closest('input,textarea,select,dialog') || note || definition) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo(!e.shiftKey)
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const keys = prefs.keys
      switch (e.key) {
        case 'Escape':
          if (focus) concentrate(false)
          else if (panel) side(undefined)
          else {
            deselect()
            choose('select')
            expand(false)
            toggleColors(false)
          }
          break
        case keys.Next:
          flip(1)
          break
        case keys.Previous:
          flip(-1)
          break
        case keys.Search:
          showPanel('Search')
          break
        case keys.Bookmark:
          bookmark(n)
          break
        case keys.Rotate:
          rotatePages([n], 90)
          break
        case keys.Focus:
          concentrate(!focus)
          break
        default:
          return
      }
      activity()
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  async function download() {
    if (
      encrypted &&
      !confirm('Export this protected PDF as an unprotected, rasterized copy with notes?')
    )
      return
    show('Preparing PDF…')
    try {
      const { annotated } = await import('./export')
      await annotated(book, doc, encrypted, show)
    } catch (e) {
      notify('Export failed. ' + errorText(e))
    } finally {
      show('')
    }
  }
  const remaining = Math.max(0, book.pages - end)
  const estimate =
    remaining * (book.turns >= 3 ? (initial.seconds + elapsed) / book.turns / (spread ? 2 : 1) : 65)
  const marked = book.bookmarks.includes(n)
  return (
    <div
      className={'reader ' + (visible ? '' : 'quiet')}
      onPointerMove={activity}
      onFocus={activity}
      onPointerDown={activity}
      onWheel={activity}
    >
      <div className="bar controls row between">
        <div className="row">
          <Icon icon={ArrowLeft} label="Back to library" onClick={close} />
          <i />
          <Icon icon={PanelLeft} label="Pages and bookmarks" onClick={() => showPanel('Pages')} />
          <Icon icon={Search} label="Search in book" onClick={() => showPanel('Search')} />
        </div>
        <div className="reader-title" title={book.title}>
          {book.title}
        </div>
        <div className="row">
          <Icon
            label={marked ? 'Remove bookmark' : 'Bookmark page'}
            icon={Bookmark}
            active={marked}
            className={marked ? 'marked' : ''}
            onClick={() => bookmark(n)}
          />
          <Icon icon={PanelRight} label="Annotations" onClick={() => showPanel('Annotations')} />
          <Icon icon={Settings2} label="Appearance" onClick={() => showPanel('Appearance')} />
          <Icon icon={Scan} label="Focus mode" className="desktop" onClick={() => concentrate(true)} />
          {document.fullscreenEnabled && (
            <Icon
              icon={full ? Minimize : Maximize}
              label="Fullscreen"
              className="desktop"
              onClick={() =>
                full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
              }
            />
          )}
          <Icon icon={MoreHorizontal} label="More tools" active={more} onClick={() => expand(!more)} />
        </div>
        {more && (
          <div className="options float extra">
            <button onClick={() => showPanel('Rotate pages')}>
              <RotateCw />
              Rotate pages
            </button>
            {'speechSynthesis' in window && (
              <button onClick={() => showPanel('Read aloud')}>
                <Volume2 />
                Read aloud
              </button>
            )}
            <button
              onClick={() => {
                concentrate(true)
                expand(false)
              }}
            >
              <Scan />
              Focus mode
            </button>
            {document.fullscreenEnabled && (
              <button
                onClick={() => {
                  expand(false)
                  if (full) void document.exitFullscreen()
                  else void document.documentElement.requestFullscreen()
                }}
              >
                <Maximize />
                Fullscreen
              </button>
            )}
            <button onClick={() => showPanel('Export')}>
              <Download />
              Export
            </button>
          </div>
        )}
      </div>
      {focus && (
        <Icon
          className="exit-focus float"
          icon={Scan}
          label="Exit focus mode"
          onClick={() => concentrate(false)}
        />
      )}
      <div
        ref={stage}
        className={'stage env ' + prefs.theme}
        style={{ backgroundColor: prefs.theme === 'Custom' ? prefs.background : undefined }}
        onPointerDown={(e) => {
          expand(false)
          toggleColors(false)
          if (sel) deselect()
          pointerDown(e)
        }}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={() => {
          pointers.current.clear()
          pinch.current = 0
        }}
      >
        <div className={'mat ' + (focus ? 'focused' : '')}>
          <div
            className={'volume ' + (prefs.flat ? 'flat ' : '') + (pair ? 'pair' : 'solo')}
            style={
              {
                filter: 'brightness(' + prefs.brightness + '%)',
                '--depth': Math.min(15, Math.max(2, book.pages * 0.036)) + 'px',
              } as React.CSSProperties
            }
          >
            {infos.map((info, i) => {
              const num = info.page.pageNumber
              return (
                <Sheet
                  key={num}
                  {...{
                    info,
                    height,
                    tool,
                    color,
                    edit,
                    selection,
                    marks: book.marks,
                    query,
                    note: write,
                    turn: dragTurn,
                    auto: prefs.auto && book.rot[num] === undefined && book.added > 0,
                    inspect: (a) => analyzePage(num, a),
                    checked: !!analysis[num],
                    blank: !!analysis[num]?.blank,
                    left: i === 0,
                    right: i === infos.length - 1,
                  }}
                />
              )
            })}
          </div>
        </div>
      </div>
      <Icon
        className="controls float arrow previous"
        label="Previous page"
        icon={ChevronLeft}
        size={24}
        disabled={first <= 1}
        onClick={() => flip(-1)}
      />
      <Icon
        className="controls float arrow forward"
        label="Next page"
        icon={ChevronRight}
        size={24}
        disabled={end >= book.pages}
        onClick={() => flip(1)}
      />
      <div className="controls tools float row">
        {!collapsed && (
          <div className="tool-scroll row">
            {instruments.map(([v, label, glyph]) => (
              <Icon
                key={v}
                label={label}
                active={tool === v}
                icon={glyph}
                onClick={() => instrument(v)}
              />
            ))}
            <button
              className="icon"
              title="Color"
              aria-label="Color"
              onClick={() => toggleColors(!colors)}
            >
              <span className="dot" style={{ background: color }} />
            </button>
            <i />
            <Icon
              icon={Undo2}
              label="Undo"
              disabled={!history.current.past.length}
              onClick={() => undo()}
            />
            <Icon
              icon={Redo2}
              label="Redo"
              disabled={!history.current.future.length}
              onClick={() => undo(false)}
            />
            <i />
            <Icon label="Rotate pages" icon={RotateCw} onClick={() => showPanel('Rotate pages')} />
            {'speechSynthesis' in window && (
              <Icon
                label={speaking ? 'Stop reading' : 'Read aloud'}
                icon={speaking ? Square : Volume2}
                onClick={() => (speaking ? stop() : showPanel('Read aloud'))}
              />
            )}
            <Icon label="Export" icon={Download} onClick={() => showPanel('Export')} />
          </div>
        )}
        <Icon
          icon={collapsed ? ChevronDown : ChevronUp}
          label={collapsed ? 'Expand toolbar' : 'Collapse toolbar'}
          onClick={() => {
            collapse(!collapsed)
            toggleColors(false)
          }}
        />
        {colors && (
          <div className="palette float row">
            {palette.map((c) => (
              <button
                key={c}
                aria-label={'Use ' + c}
                className={'dot ' + (color === c ? 'selected' : '')}
                style={{ background: c }}
                onClick={() => {
                  paint(c)
                  toggleColors(false)
                }}
              />
            ))}
          </div>
        )}
      </div>
      {sel && (
        <div className="selection float row">
          {instruments.slice(2, 5).map(([v, l, g]) => (
            <Icon key={v} icon={g} label={l + ' selection'} onClick={() => instrument(v)} />
          ))}
          <Icon icon={BookA} label="Define word" onClick={lookup} />
          <Icon icon={X} label="Dismiss selection" onClick={deselect} />
        </div>
      )}
      <div className="controls bottom float row">
        <div className="row zooms">
          <Icon icon={ZoomOut} label="Zoom out" onClick={() => zoomTo(zoom - 0.2)} />
          <button
            className="percent"
            onClick={() => {
              fitWidth(false)
              magnify(1)
            }}
          >
            {Math.round(zoom * 100)}%
          </button>
          <Icon icon={ZoomIn} label="Zoom in" onClick={() => zoomTo(zoom + 0.2)} />
          <Icon
            icon={MoveHorizontal}
            label="Fit width"
            active={wide}
            onClick={() => {
              fitWidth(true)
              magnify(1)
            }}
          />
          <Icon
            icon={Expand}
            label="Fit screen"
            onClick={() => {
              fitWidth(false)
              magnify(1)
            }}
          />
          <i />
          <Icon
            icon={spread ? File : BookOpen}
            label={spread ? 'Single page' : 'Double page'}
            onClick={() => {
              force(!spread)
              set({ spread: !spread })
            }}
          />
        </div>
        <i />
        <div className="row navigator">
          <Icon
            icon={ChevronLeft}
            label="Go back one view"
            disabled={first <= 1}
            onClick={() => flip(-1)}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault()
              go(+jump)
            }}
          >
            <input
              aria-label="Page number"
              inputMode="numeric"
              value={jump}
              onFocus={(e) => e.target.select()}
              onChange={(e) => type(e.target.value.replace(/\D/g, ''))}
              onBlur={() => go(+jump)}
            />{' '}
            / {book.pages}
          </form>
          <Icon
            icon={ChevronRight}
            label="Go ahead one view"
            disabled={end >= book.pages}
            onClick={() => flip(1)}
          />
          <input
            type="range"
            aria-label="Reading progress"
            min="1"
            max={book.pages}
            value={n}
            onChange={(e) => go(+e.target.value)}
          />
        </div>
        <small title="Estimated reading time remaining">
          {remaining ? '~' + duration(estimate) + ' left' : 'Finished'}
        </small>
      </div>
      {panel && (
        <>
          <div className="shade" onClick={() => side(undefined)} />
          <Panels
            {...{
              panel,
              encrypted,
              prefs,
              set,
              book,
              doc,
              bookmark,
              query,
              search,
              remove,
              note: write,
              go,
              show: side,
              rotatePages,
              download,
              close: () => side(undefined),
              speak,
              speaking,
            }}
          />
        </>
      )}
      {note && (
        <Modal title={note.text ? 'Edit note' : 'Sticky note'} close={() => write(undefined)}>
          {encrypted && <p>Notes are saved without a password in this browser and in backups.</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const text = String(new FormData(e.currentTarget).get('body')).trim()
              if (!text) return
              edit([...book.marks.filter((m) => m.id !== note.id), { ...note, text }])
              write(undefined)
              choose('select')
            }}
          >
            <textarea
              autoFocus
              spellCheck={!encrypted}
              required
              name="body"
              rows={5}
              defaultValue={note.text}
              placeholder="Write a note…"
            />
            <div className="row between">
              {note.text && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    remove(note)
                    write(undefined)
                  }}
                >
                  <Trash2 size={17} />
                  Delete
                </button>
              )}
              <button className="primary">Save note</button>
            </div>
          </form>
        </Modal>
      )}
      {definition && (
        <Modal title="Webster’s Dictionary" close={() => define('')}>
          <p>{definition}</p>
        </Modal>
      )}
      {message && <div className="toast">{message}</div>}
    </div>
  )
}
