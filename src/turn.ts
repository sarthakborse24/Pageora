// Bend a snapshot into narrow vertical strips. Each strip follows the same
// curved sheet, with a little more lift and delay towards the free edge.
export function turnAnimation(dir: number, spread: boolean, speed: number) {
  const sheets = document.querySelectorAll<HTMLElement>('.sheet')
  const sheet = dir === 1 ? sheets[sheets.length - 1] : sheets[0]
  const source = sheet?.querySelector('canvas')
  if (!source) return
  const box = sheet.getBoundingClientRect()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const w = box.width,
    h = box.height,
    spine = dir === 1 ? box.left : box.right
  const ratio = Math.min(2, devicePixelRatio)
  canvas.width = w * 2.6 * ratio
  canvas.height = h * 1.4 * ratio
  Object.assign(canvas.style, {
    position: 'fixed',
    zIndex: 4,
    pointerEvents: 'none',
    left: spine - w * 1.3 + 'px',
    top: box.top - 0.2 * h + 'px',
    width: w * 2.6 + 'px',
    height: h * 1.4 + 'px',
  })
  document.querySelector('.reader')!.appendChild(canvas)
  ctx.scale(ratio, ratio)
  ctx.translate(w * 1.3, h * 0.2)
  const front = document.createElement('canvas')
  front.width = w * ratio
  front.height = h * ratio
  const c = front.getContext('2d')!
  const bounds = source.getBoundingClientRect()
  c.translate(front.width / 2, front.height / 2)
  const r = Number(sheet.dataset.rotation)
  c.rotate((r * Math.PI) / 180)
  const sw = (r % 180 ? bounds.height : bounds.width) * ratio,
    sh = (r % 180 ? bounds.width : bounds.height) * ratio
  c.drawImage(source, -sw / 2, -sh / 2, sw, sh)
  const flipFace = dir === 1 ? '.sheet.first' : '.sheet.last'
  const originalTheme = getComputedStyle(source.parentElement!).filter
  if (originalTheme !== 'none') canvas.style.filter = originalTheme
  const overlay = sheet.querySelector('svg.ink')!
  const picture = new Image()
  picture.onload = () => c.drawImage(picture, -sw / 2, -sh / 2, sw, sh)
  picture.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      overlay.outerHTML.replace(
        '<svg',
        '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"',
      ),
    )
  let fraction = 0,
    bend = 0
  let reverse: HTMLCanvasElement | undefined
  const initial = sheet.style.visibility
  function paint(t: number, vertical = bend) {
    bend = vertical
    if (spread && !reverse && t > 0.28) {
      const incoming = document.querySelector<HTMLElement>(flipFace)
      if (incoming && !Array.from(sheets).includes(incoming) && Number(incoming.dataset.rotation) === 0)
        reverse = incoming.querySelector('canvas') ?? undefined
    }
    fraction = t
    sheet.style.visibility = 'hidden'
    ctx.clearRect(-1.3 * w, -0.2 * h, 2.6 * w, 1.4 * h)
    const lift = Math.sin(t * Math.PI),
      angle = t * Math.PI * (spread ? 1 : 0.62)
    ctx.globalAlpha = spread ? Math.min(1, (1 - t) * 7) : Math.min(1, (1 - t) * 4)
    const shadow = ctx.createLinearGradient(-w * 0.65, 0, w * 0.65, 0)
    shadow.addColorStop(0, 'transparent')
    shadow.addColorStop(0.5, 'rgba(34,24,17,' + lift * 0.27 + ')')
    shadow.addColorStop(1, 'transparent')
    ctx.fillStyle = shadow
    ctx.fillRect(-w * 0.65, 0, w * 1.3, h)
    const slices = 64
    let x = 0
    for (let i = 0; i < slices; i++) {
      const u = i / slices,
        theta = angle + lift * (u - 0.38) * 1.14
      const next = x + ((dir * w) / slices) * Math.cos(theta)
      const depth = lift * (0.07 * u + 0.032 * Math.sin(u * Math.PI))
      const y = -depth * h * 1.2 + vertical * lift * w * u * u * 0.48
      const a = Math.min(next, x),
        b = Math.abs(next - x) + 1,
        H = h * (1 + depth * 1.85)
      ctx.fillStyle = '#fffbee'
      ctx.fillRect(a, y, b, H)
      if (Math.cos(theta) > 0)
        ctx.drawImage(
          front,
          ((dir === 1 ? i : slices - i - 1) * front.width) / slices,
          0,
          front.width / slices,
          front.height,
          a,
          y,
          b,
          H,
        )
      else if (reverse)
        ctx.drawImage(
          reverse,
          ((dir === 1 ? slices - i - 1 : i) * reverse.width) / slices,
          0,
          reverse.width / slices,
          reverse.height,
          a,
          y,
          b,
          H,
        )
      ctx.fillStyle = 'rgba(42,29,10,' + 0.28 * Math.abs(Math.sin(theta)) + ')'
      ctx.fillRect(a, y, b, H)
      x = next
    }
  }
  return {
    paint,
    finish: (commit: boolean) => {
      const start = performance.now(),
        from = fraction,
        end = commit ? 1 : 0
      if (commit) sheet.style.visibility = initial
      function frame(now: number) {
        const t = Math.min(1, (now - start) / Math.max(100, speed * Math.abs(end - from)))
        paint(from + (end - from) * (0.5 - 0.5 * Math.cos(Math.PI * t)))
        if (t < 1) requestAnimationFrame(frame)
        else {
          sheet.style.visibility = initial
          canvas.remove()
        }
      }
      requestAnimationFrame(frame)
    },
  }
}
let audio: AudioContext | undefined
export function rustle() {
  if (!window.AudioContext) return
  const ctx = (audio ??= new AudioContext())
  const b = ctx.createBuffer(1, ctx.sampleRate * 0.33, ctx.sampleRate)
  const data = b.getChannelData(0)
  let prev = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / data.length
    prev = prev * 0.8 + (Math.random() - 0.5) * 0.18
    data[i] = prev * Math.sin(t * Math.PI) * (0.7 + 0.3 * Math.sin(t * 28))
  }
  const source = ctx.createBufferSource()
  source.buffer = b
  source.connect(ctx.destination)
  source.start()
}
