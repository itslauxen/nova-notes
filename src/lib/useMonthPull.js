import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

const WALL = 110 // quanto puxar além da borda, em px do dedo, para trocar de mês
const WHEEL_WALL = 260 // o mesmo no trackpad, que anda bem mais por gesto
const QUIET = 130 // ms sem eventos de rolagem = o gesto acabou
const soft = (over) => 84 * (1 - Math.exp(-over / 130)) // a resistência: anda cada vez menos

// Puxar o mês de lado dentro de .habit-days (dedo ou trackpad) encontra resistência e,
// passando dela, vai para o mês vizinho.
// Escreve no elemento: --x (posição), --o (opacidade), --p (o quanto já puxou, 0..1) e data-pull.
// month: muda a cada mês (falso enquanto o elemento não existe)
export function useMonthPull(ref, { month, onMove }) {
  const s = useRef({ raf: 0, busy: false, enter: 0 }).current
  const cb = useRef()
  cb.current = onMove

  const put = (x, over = 0, wall = WALL) => {
    const el = ref.current
    if (!el) return
    const p = Math.min(1, Math.abs(over) / wall)
    el.style.setProperty('--x', x - Math.sign(over) * soft((Math.abs(over) * WALL) / wall) + 'px')
    el.style.setProperty('--p', p.toFixed(3))
    if (over) el.dataset.pull = over > 0 ? 'next' : 'prev'
    const armed = p === 1
    if (armed && !el.classList.contains('armed')) navigator.vibrate?.(8)
    el.classList.toggle('armed', armed)
  }
  const shown = () => parseFloat(ref.current.style.getPropertyValue('--x')) || 0
  // desliza da posição que está na tela até `to`; tau = tempo da freada
  const glide = (to, tau) => {
    cancelAnimationFrame(s.raf)
    const from = shown(), t0 = performance.now()
    put(from)
    const step = (t) => {
      if (!ref.current) return
      const x = to + (from - to) * Math.exp(-Math.max(0, t - t0) / tau)
      const end = Math.abs(x - to) < 0.5
      put(end ? to : x)
      if (!end) s.raf = requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }

  // sai para um lado e o mês novo entra pelo outro
  const go = useCallback((dir) => {
    const el = ref.current
    if (s.busy) return
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return cb.current(dir)
    s.enter = dir
    s.busy = true
    el.style.setProperty('--o', 0)
    glide(shown() - dir * 90, 55)
    setTimeout(() => { s.busy = false; if (ref.current) cb.current(dir) }, 150)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const dir = s.enter
    s.enter = 0
    cancelAnimationFrame(s.raf)
    el.style.setProperty('--o', 1)
    put(dir * 80)
    if (dir) glide(0, 85)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let touch = null, wheel = null, quiet = 0

    /* ---- dedo ---- */
    const down = (e) => {
      if (e.pointerType === 'mouse' || touch || s.busy || !e.target.closest('.habit-days')) return
      touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, over: 0, moved: false }
    }
    const move = (e) => {
      if (e.pointerId !== touch?.id) return
      const dx = e.clientX - touch.x0
      if (!touch.moved) {
        if (Math.abs(dx) < 7 || Math.abs(dx) < Math.abs(e.clientY - touch.y0)) return
        touch.moved = true
        touch.x0 += Math.sign(dx) * 7 // sem pulo ao começar
        cancelAnimationFrame(s.raf)
        el.setPointerCapture(touch.id)
      }
      touch.over = touch.x0 - e.clientX // > 0: puxando para o próximo mês
      put(0, touch.over)
    }
    const up = (e) => {
      if (e.pointerId !== touch?.id) return
      const g = touch
      touch = null
      if (!g.moved) return
      swallow = e.timeStamp
      if (e.type === 'pointerup' && Math.abs(g.over) >= WALL) go(Math.sign(g.over))
      else glide(0, 80)
    }
    // soltar o dedo depois de arrastar não marca o dia
    let swallow = -1000
    const click = (e) => {
      if (e.timeStamp - swallow < 80) { e.preventDefault(); e.stopPropagation() }
    }

    /* ---- trackpad ---- */
    // depois de trocar de mês sobra embalo (mais de 1 s no Mac). Ele só perde força: se ela volta
    // a subir, muda de lado ou há uma pausa, são os dedos de novo e vale outra troca
    // A força é medida em janelas de 50 ms, porque de um evento para o outro ela oscila
    const again = (g, dx, t) => {
      const pause = t - g.t
      g.t = t
      if (pause > 110) return true
      if (dx * g.dir < 0 && Math.abs(dx) > 2) return true
      g.sum += Math.abs(dx)
      if (t - g.from < 50) return false
      const rate = g.sum / (t - g.from)
      g.sum = 0
      g.from = t
      g.peak = Math.max(g.peak, rate)
      const rose = rate > g.low * 1.7 + 0.3
      if (rate < g.peak * 0.7) g.low = Math.min(g.low, rate)
      return rose
    }
    const onWheel = (e) => {
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0)
      if (!wheel && Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return
      e.preventDefault() // nem rolar a página, nem o "voltar" do navegador
      clearTimeout(quiet)
      quiet = setTimeout(() => {
        const back = wheel?.over
        wheel = null
        if (back && !s.busy) glide(0, 80)
      }, QUIET)
      // avalia até durante a animação: parar de medir pareceria uma pausa dos dedos
      if (wheel?.done && again(wheel, dx, e.timeStamp) && !s.busy) wheel = null
      if (!wheel) {
        cancelAnimationFrame(s.raf)
        wheel = { over: 0, done: s.busy, dir: Math.sign(dx), t: e.timeStamp, from: e.timeStamp, sum: 0, peak: 0, low: Infinity }
      }
      if (wheel.done) return // o embalo que sobrou não pula outro mês
      wheel.over += e.deltaMode ? dx * 16 : dx
      put(0, wheel.over, WHEEL_WALL)
      if (Math.abs(wheel.over) >= WHEEL_WALL) {
        const dir = Math.sign(wheel.over)
        Object.assign(wheel, { done: true, over: 0, dir, t: e.timeStamp, from: e.timeStamp })
        go(dir)
      }
    }

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('click', click, true)
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      clearTimeout(quiet)
      cancelAnimationFrame(s.raf)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('click', click, true)
      el.removeEventListener('wheel', onWheel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!month])

  return go
}
