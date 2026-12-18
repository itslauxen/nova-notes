import { accentForThree } from '../theme/palette'

// Molduras animadas: detalhes discretos nos cantos e bordas, na cor do tema.
// Cada uma declara onde fica (area, posicionada em styles/frames.css), o teto de
// quadros (fps) e make(w, h, ink), que prepara tudo e devolve draw(ctx, t).
// px > 1: desenha numa grade de poucos pontos e o navegador amplia (já sai macio).

const TAU = Math.PI * 2
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (a, b, v) => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k) }

// sorteio com semente: a moldura não muda de desenho ao redimensionar ou trocar a cor
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// ruído suave 2D (0–1) numa tabela que se repete a cada 256
const GRID = (() => { const r = seeded(11); return Float32Array.from({ length: 65536 }, r) })()
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  let u = x - xi, v = y - yi
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
  const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) << 8, y1 = ((yi + 1) & 255) << 8
  const a = GRID[y0 + x0], b = GRID[y0 + x1], c = GRID[y1 + x0], d = GRID[y1 + x1]
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const fbm = (x, y) => noise(x, y) * 0.53 + noise(x * 2.1 + 17, y * 2.1 + 5) * 0.3 + noise(x * 4.3 + 41, y * 4.3 + 23) * 0.17

// tons a partir da cor do tema: ink(clareza, opacidade, giro da matiz, saturação)
function inkOf(color, mode) {
  const { h, s, l } = accentForThree(color, mode)
  const hslOf = (dl, dh, ks) => [(h * 360 + dh + 360) % 360, s * ks, clamp01(l + (mode === 'dark' ? dl : -dl))]
  const ink = (dl = 0, a = 1, dh = 0, ks = 1) => {
    const [hh, ss, ll] = hslOf(dl, dh, ks)
    return `hsla(${hh.toFixed(1)}, ${(ss * 100).toFixed(1)}%, ${(ll * 100).toFixed(1)}%, ${a})`
  }
  ink.rgb = (dl = 0, dh = 0, ks = 1) => {
    const [hh, ss, ll] = hslOf(dl, dh, ks)
    const f = (n) => { const k = (n + hh / 30) % 12; return 255 * (ll - ss * Math.min(ll, 1 - ll) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) }
    return [f(0), f(8), f(4)]
  }
  return ink
}

// bolinha de luz pronta para carimbar (mais leve que criar gradiente por quadro)
function glow(ink) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, ink(0.2, 1)); r.addColorStop(0.12, ink(0.1, 0.8)); r.addColorStop(0.35, ink(0, 0.22)); r.addColorStop(1, ink(0, 0))
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  return c
}

const FRAMES = {
  // fumaça subindo dos dois cantos de baixo
  smoke: {
    area: 'bottom', fps: 20, px: 6,
    make(w, h, ink) {
      const cols = Math.ceil(w / 6), rows = Math.ceil(h / 6)
      const img = new ImageData(cols, rows)
      const [r, g, b] = ink.rgb(0.1, 0, 0.55)
      const reach = Math.min(w * 0.46, 480)
      return (ctx, t) => {
        for (let j = 0, o = 0; j < rows; j++) {
          const y = h - j * 6
          for (let i = 0; i < cols; i++, o += 4) {
            const x = i * 6, left = x < w / 2
            const m = 1 - Math.hypot((left ? x : w - x) / reach, y / h)
            if (m <= 0) { img.data[o + 3] = 0; continue }
            // cada canto tem sua própria fumaça; o ruído distorcido por ruído faz os fiapos
            const nx = x / 165 + (left ? 0 : 60), ny = t * 0.17 - y / 150
            const q = fbm(nx * 1.4 + 9, ny * 1.2 - t * 0.05) - 0.5
            const p = fbm(nx * 1.4 - 37, ny * 1.2 + t * 0.04) - 0.5
            const f = fbm(nx * 1.3 + q * 2.2, ny * 1.1 + p * 2.2)
            img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b
            img.data[o + 3] = smooth(0.3, 0.86, f) * smooth(0, 0.9, m) * 140 + GRID[o & 65535]
          }
        }
        ctx.putImageData(img, 0, 0)
      }
    },
  },

  // poeira espacial: grãos em órbita lenta, como um pedaço de anel no canto
  dust: {
    area: 'corner-tr', fps: 30,
    make(w, h, ink) {
      const rnd = seeded(5), size = Math.min(w, h)
      const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
      const lanes = [0.46, 0.64, 0.86]
      const grains = Array.from({ length: Math.round(size * 1.25) }, () => {
        const lane = Math.floor(rnd() * 3)
        const r = lanes[lane] + gauss() * [0.07, 0.09, 0.13][lane]
        return {
          r: r * size, a: rnd(), v: 0.0042 / Math.pow(Math.max(r, 0.2), 1.5),
          s: rnd() < 0.07 ? 1.1 + rnd() * 0.8 : 0.45 + rnd() * 0.6,
          o: 0.4 + rnd() * 0.6, tw: rnd() * TAU, c: Math.floor(rnd() * 3),
        }
      })
      const tones = [ink(0.05), ink(0.2, 1, 0, 0.7), ink(0.08, 1, 34)]
      const mist = mistOf(w, h, size, ink)
      return (ctx, t) => {
        ctx.drawImage(mist, 0, 0, w, h)
        for (const p of grains) {
          // só o quarto de volta que aparece; some e surge em fade nas pontas
          const k = (p.a + t * p.v) % 1
          const a = Math.PI * (0.42 + k * 0.66)
          ctx.globalAlpha = p.o * smooth(0, 0.14, k) * smooth(1, 0.86, k) * (0.72 + 0.28 * Math.sin(t * 0.9 + p.tw))
          ctx.fillStyle = tones[p.c]
          const x = w + Math.cos(a) * p.r * 1.06, y = Math.sin(a) * p.r * 0.8
          ctx.beginPath()
          ctx.arc(x, y, p.s, 0, TAU)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }
    },
  },

  // aurora: cortinas de luz na borda de cima, mais fortes nos cantos
  aurora: {
    area: 'top', fps: 20, px: 5,
    make(w, h, ink) {
      const cols = Math.ceil(w / 5), rows = Math.ceil(h / 5)
      const img = new ImageData(cols, rows)
      const low = ink.rgb(0.04), high = ink.rgb(0, 46)
      return (ctx, t) => {
        img.data.fill(0)
        for (let i = 0; i < cols; i++) {
          const x = i * 5
          // o meio e o lado do título ficam mais apagados
          const side = 0.18 + 0.82 * smooth(0.45, 1, x / w) + 0.3 * smooth(0.3, 0, x / w)
          for (let c = 0; c < 2; c++) {
            const bend = noise(x / 210 + t * 0.05 + c * 40, t * 0.07 + c * 9)
            const foot = h * (0.34 + c * 0.16 + bend * 0.42)
            const ray = 0.35 + 0.65 * noise(x / 17 + bend * 7 + c * 70, t * 0.28)
            const glowing = smooth(0.2, 0.75, noise(x / 160 - t * 0.06 + c * 25, t * 0.05 + 3))
            const power = side * ray * (0.25 + glowing) * (c ? 70 : 105)
            const tall = h * (0.2 + 0.28 * ray)
            for (let j = 0; j < rows; j++) {
              const d = foot - j * 5
              const a = power * (d > 0 ? Math.exp(-d / tall) * smooth(0, 14, d) : 0)
              if (a < 0.5) continue
              const o = (j * cols + i) * 4, k = clamp01(d / (h * 0.5)), was = img.data[o + 3], sum = was + a
              for (let n = 0; n < 3; n++) img.data[o + n] = (img.data[o + n] * was + (low[n] + (high[n] - low[n]) * k) * a) / sum
              img.data[o + 3] = sum
            }
          }
        }
        ctx.putImageData(img, 0, 0)
      }
    },
  },

  // circuito: trilhas saindo do canto, com pulsos de luz correndo por elas
  circuit: {
    area: 'corner-br', fps: 30,
    make(w, h, ink) {
      const rnd = seeded(23), step = 20, used = new Set(), traces = []
      const dirs = [[-1, 0], [-1, -1], [0, -1]] // esquerda, diagonal, cima: nunca se cruzam
      const nx = Math.floor(w / step), ny = Math.floor(h / step)
      for (let n = 0; n < 40; n++) {
        const side = n % 2
        let x = side ? nx : nx - 1 - Math.floor(rnd() * nx * 0.8)
        let y = side ? ny - 1 - Math.floor(rnd() * ny * 0.8) : ny
        let d = side ? 0 : 2
        const pts = [[x, y]], cells = [`${x},${y}`], len = 4 + Math.floor(rnd() * 11)
        if (used.has(cells[0])) continue
        for (let i = 0; i < len; i++) {
          if (i > 1 && rnd() < 0.3) d = d === 1 ? (rnd() < 0.5 ? 0 : 2) : 1
          const tx = x + dirs[d][0], ty = y + dirs[d][1]
          if (used.has(`${tx},${ty}`)) break
          x = tx; y = ty
          pts.push([x, y]); cells.push(`${x},${y}`)
        }
        if (pts.length < 4) continue
        cells.forEach((c) => used.add(c))
        // encosta o canto da grade no canto do canvas
        const line = pts.map(([px, py]) => [w - (nx - px) * step, h - (ny - py) * step])
        const at = [0]
        for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
        traces.push({ line, at, total: at[at.length - 1], v: 46 + rnd() * 34, wait: 260 + rnd() * 520, off: rnd() * 900 })
      }
      const point = (tr, s) => {
        let i = 1
        while (i < tr.at.length - 1 && tr.at[i] < s) i++
        const k = clamp01((s - tr.at[i - 1]) / (tr.at[i] - tr.at[i - 1])), a = tr.line[i - 1], b = tr.line[i]
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
      }
      const spark = glow(ink)
      const fade = fadeFrom(w, h, Math.max(420, Math.hypot(w, h) * 0.92))
      return (ctx, t) => {
        ctx.lineWidth = 1
        ctx.lineJoin = 'round'
        ctx.strokeStyle = ink(0, 0.46)
        ctx.beginPath()
        for (const tr of traces) {
          tr.line.forEach(([x, y], i) => (i < tr.line.length - 1 ? (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)) : 0))
          const [x, y] = point(tr, tr.total - 3)
          ctx.lineTo(x, y)
        }
        ctx.stroke()
        for (const tr of traces) {
          const [ex, ey] = tr.line[tr.line.length - 1]
          const s = (t * tr.v + tr.off) % (tr.total + tr.wait)
          // a ilha da ponta acende quando o pulso chega e apaga devagar
          const lit = s > tr.total ? Math.exp(-(s - tr.total) / 55) : 0
          ctx.strokeStyle = ink(0.06, 0.5 + lit * 0.5)
          ctx.beginPath()
          ctx.arc(ex, ey, 3, 0, TAU)
          ctx.stroke()
          if (lit > 0.02) { ctx.globalAlpha = lit * 0.8; ctx.drawImage(spark, ex - 13, ey - 13, 26, 26); ctx.globalAlpha = 1 }
          if (s - 60 > tr.total) continue
          // rastro em pedacinhos, cada vez mais apagado
          for (let k = 0; k < 10; k++) {
            const a = s - k * 6, b = a - 6
            if (a > tr.total || b < 0) continue
            ctx.strokeStyle = ink(0.1, 0.85 * (1 - k / 10) ** 1.6)
            ctx.lineWidth = 1.4
            ctx.beginPath()
            ctx.moveTo(...point(tr, a)); ctx.lineTo(...point(tr, b))
            ctx.stroke()
          }
          ctx.lineWidth = 1
          if (s <= tr.total) { const [x, y] = point(tr, s); ctx.drawImage(spark, x - 8, y - 8, 16, 16) }
        }
        fade(ctx)
      }
    },
  },

  // ondas: fita de linhas finas torcendo na borda de baixo
  waves: {
    area: 'bottom', fps: 30,
    make(w, h, ink) {
      const lines = 16, step = 14
      // as linhas vão se apagando no meio, onde fica o texto
      const paint = (ctx, a) => {
        const g = ctx.createLinearGradient(0, 0, w, 0)
        g.addColorStop(0, ink(0, a)); g.addColorStop(0.3, ink(0, a * 0.28, 8)); g.addColorStop(0.6, ink(0, a * 0.28, 16)); g.addColorStop(1, ink(0.04, a, 24))
        return g
      }
      const tones = []
      return (ctx, t) => {
        ctx.lineWidth = 1
        for (let n = 0; n < lines; n++) {
          const k = n / (lines - 1)
          ctx.strokeStyle = tones[n] ||= paint(ctx, 0.12 + 0.42 * Math.sin(k * Math.PI) ** 2)
          ctx.beginPath()
          for (let x = -step; x <= w + step; x += step) {
            const open = 0.35 + 0.65 * Math.abs(x / w - 0.5) * 2 // mais aberta nas pontas
            const twist = Math.sin(x / 330 + t * 0.16) * 0.8 + Math.sin(x / 190 - t * 0.11) * 0.35
            const y = h * (0.74 + 0.1 * Math.sin(x / 270 - t * 0.2)) + (k - 0.5) * twist * h * 0.62 * open + Math.sin(x / 120 + t * 0.35 + k * 2.4) * h * 0.035
            if (x < 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()
        }
      }
    },
  },

  // vaga-lumes: poucas luzes passeando perto do chão, acendendo e apagando
  fireflies: {
    area: 'bottom', fps: 30,
    make(w, h, ink) {
      const rnd = seeded(31), spark = glow(ink)
      const bugs = Array.from({ length: Math.round(Math.min(26, 9 + w / 70)) }, (_, i) => {
        const edge = rnd() ** 1.7 * 0.4 * w // quase todos perto dos cantos
        return {
          x: i % 2 ? w - edge : edge, y: h * (0.95 - rnd() ** 1.3 * 0.8),
          s: 12 + rnd() ** 2 * 26, a: 22 + rnd() * 46, p: rnd() * TAU, q: rnd() * TAU,
          v: 0.1 + rnd() * 0.16, b: 0.35 + rnd() * 0.5,
        }
      })
      return (ctx, t) => {
        for (const f of bugs) {
          const x = f.x + Math.sin(t * f.v + f.p) * f.a + Math.sin(t * f.v * 2.3 + f.q) * f.a * 0.3
          const y = f.y + Math.cos(t * f.v * 1.4 + f.q) * f.a * 0.5 + Math.sin(t * f.v * 2.9 + f.p) * 6
          const on = smooth(-0.35, 0.9, Math.sin(t * f.b + f.p * 3))
          ctx.globalAlpha = 0.07 + on * 0.75 * smooth(0, h * 0.3, y)
          const s = f.s * (0.8 + on * 0.35)
          ctx.drawImage(spark, x - s / 2, y - s / 2, s, s)
        }
        ctx.globalAlpha = 1
      }
    },
  },
}

// névoa parada atrás da poeira (desenhada uma vez só)
function mistOf(w, h, size, ink) {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w / 4); c.height = Math.ceil(h / 4)
  const g = c.getContext('2d')
  g.scale(0.25, 0.25)
  g.translate(w, 0)
  g.scale(1.06, 0.8)
  const r = g.createRadialGradient(0, 0, size * 0.2, 0, 0, size)
  r.addColorStop(0, ink(0, 0)); r.addColorStop(0.4, ink(0, 0.1)); r.addColorStop(0.62, ink(0, 0.07, 30)); r.addColorStop(1, ink(0, 0))
  g.fillStyle = r
  g.fillRect(-w, 0, w, h * 1.3)
  return c
}

// apaga o desenho conforme se afasta do canto de baixo à direita
function fadeFrom(x, y, radius) {
  let g
  return (ctx) => {
    if (!g) {
      g = ctx.createRadialGradient(x, y, 0, x, y, radius)
      g.addColorStop(0, '#000'); g.addColorStop(0.35, 'rgba(0,0,0,.8)'); g.addColorStop(0.85, 'rgba(0,0,0,0)')
    }
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = g
    ctx.fillRect(0, 0, x, y)
    ctx.globalCompositeOperation = 'source-over'
  }
}

// opções do seletor, na ordem em que aparecem
export const FRAME_IDS = ['none', 'matrix', ...Object.keys(FRAMES)]
export const frameArea = (id) => FRAMES[id]?.area

// Toca a moldura num canvas e devolve a função que para. Só anima com a aba
// visível e o canvas na tela; com "reduzir movimento" fica um quadro parado.
// zoom > 1 encolhe o desenho (prévias).
export function playFrame(canvas, id, { color, mode, zoom = 1 }) {
  const { fps, px, make } = FRAMES[id]
  const ctx = canvas.getContext('2d')
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  const ink = inkOf(color, mode)
  let draw = null, raf = 0, timer = 0, seen = false, w = 0, h = 0

  const paint = (t) => {
    ctx.clearRect(0, 0, w, h)
    draw(ctx, t)
  }
  const tick = (now) => {
    if (draw) paint(now / 1000)
    // espera num timer, não no rAF: entre um quadro e outro o navegador descansa
    timer = setTimeout(() => { raf = requestAnimationFrame(tick) }, 1000 / fps - 10)
  }
  const sync = () => {
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    if (calm.matches) { if (draw) paint(40) }
    else if (seen && !document.hidden) raf = requestAnimationFrame(tick)
  }
  const resize = () => {
    w = canvas.clientWidth * zoom; h = canvas.clientHeight * zoom
    if (!w || !h) { draw = null; return }
    const scale = px ? 1 / px : Math.min(window.devicePixelRatio || 1, 1.5) / zoom
    canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale)
    if (!px) ctx.setTransform(scale, 0, 0, scale, 0, 0)
    draw = make(w, h, ink)
    paint(calm.matches ? 40 : performance.now() / 1000)
  }

  const ro = new ResizeObserver(resize)
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync() })
  ro.observe(canvas)
  io.observe(canvas)
  document.addEventListener('visibilitychange', sync)
  calm.addEventListener('change', sync)
  return () => {
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    ro.disconnect()
    io.disconnect()
    document.removeEventListener('visibilitychange', sync)
    calm.removeEventListener('change', sync)
  }
}
