import { useLayoutEffect, useRef } from 'react'
import { useExit } from './useExit'

// Botão que vira painel: ao abrir, o painel cresce a partir do botão; ao fechar,
// encolhe de volta nele. Uma "pele" (fundo + sombra) muda de tamanho e o painel
// acompanha recortado, sem esticar o texto.
const SPRING = 'linear(0, 0.064, 0.206, 0.37, 0.526, 0.661, 0.769, 0.851, 0.91, 0.95, 0.977, 0.993, 1.002, 1.006, 1.008, 1.008, 1.007, 1.005, 1)'
const OUT = 'cubic-bezier(0.3, 0.9, 0.3, 1)'
const IN_MS = 404
const OUT_MS = 240

const closing = new WeakMap() // botão -> interrompe a volta em andamento

const rect = (el) => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height }
}

// o botão está mesmo à vista? (rolado para fora ou no drawer fechado não serve)
function reachable(el) {
  if (!el?.isConnected) return false
  const bar = el.closest('.sidebar')
  if (bar && getComputedStyle(bar).position === 'fixed' && !bar.classList.contains('open')) return false
  const r = rect(el)
  return document.elementsFromPoint(r.x + r.w / 2, r.y + r.h / 2).includes(el)
}

function play({ panel, source, from, to, full, up, opening }) {
  const opts = { duration: opening ? IN_MS : OUT_MS, easing: opening ? SPRING : OUT }
  const r0 = getComputedStyle(opening ? source : panel).borderRadius
  const r1 = getComputedStyle(opening ? panel : source).borderRadius

  const skin = document.createElement('div')
  skin.className = 'morph-skin' + (opening ? '' : ' closing')
  skin.setAttribute('aria-hidden', 'true')
  const size = (r, radius) => ({ left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', borderRadius: radius })
  Object.assign(skin.style, size(to, r1))

  // cópia do botão presa ao canto de onde ele cresce; some (ou volta) no caminho
  const face = source.cloneNode(true)
  const s = rect(source)
  // preso ao lado do painel em que o botão está: o conteúdo fica parado e a caixa abre
  // (ou fecha) sobre ele, em vez de o texto correr atrás do botão
  const right = Math.abs(s.x + s.w - full.x - full.w) < Math.abs(s.x - full.x)
  face.inert = true
  face.querySelectorAll('.click-light').forEach((n) => n.remove())
  face.classList.add('morph-face')
  // += : mantém as variáveis do próprio botão (ex.: o recuo da linha na sidebar)
  face.style.cssText += `;opacity:1;transform:none;width:${s.w}px;height:${s.h}px;font-size:${getComputedStyle(source).fontSize};${up ? 'bottom' : 'top'}:0${right ? ';left:auto;right:0' : ''}`
  skin.append(face)
  panel.before(skin)
  panel.classList.add('morphing')

  const shape = (r, radius) => ({
    transform: `translate(${right ? r.x + r.w - full.x - full.w : r.x - full.x}px, ${up ? r.y + r.h - full.y - full.h : r.y - full.y}px)`,
    clipPath: `inset(${up ? full.h - r.h : 0}px ${right ? 0 : full.w - r.w}px ${up ? 0 : full.h - r.h}px ${right ? full.w - r.w : 0}px round ${radius})`,
  })
  const fill = opening ? 'none' : 'forwards'
  const main = skin.animate([size(from, r0), size(to, r1)], { ...opts, fill })
  // conteúdo que já estava no botão e continua no painel: não pisca
  const keep = panel.querySelector('[data-morph-keep]')
  if (keep) face.style.visibility = 'hidden'
  // e o botão real segue por baixo só com o fundo: dois textos sobrepostos, mesmo
  // alinhados, engrossam as letras por um instante (parecia piscar)
  if (keep) source.dataset.morphUnder = ''
  else source.style.opacity = '0'
  const all = [main, panel.animate([shape(from, r0), shape(to, r1)], { ...opts, fill })]
  if (keep) {
    // só a pele dissolve: a linha segue inteira, com o fundo que o botão tinha (dois
    // fundos trocando ao mesmo tempo escurecem no meio do caminho)
    const backgroundColor = getComputedStyle(source).backgroundColor
    if (opening) all.push(skin.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 70 }), keep.animate([{ backgroundColor }, { backgroundColor }], { duration: 200 }))
    else {
      const late = { duration: 110, delay: OUT_MS - 110, fill: 'forwards' }
      all.push(skin.animate([{ opacity: 1 }, { opacity: 0 }], late))
    }
  }
  all.push(opening
    ? face.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 130, fill: 'forwards' })
    : face.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: 80, fill: 'both' }))
  ;[...panel.children].filter((n) => n !== keep).forEach((n, i) => all.push(opening
    ? n.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 260, delay: 60 + i * 30, easing: OUT, fill: 'backwards' })
    : n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, fill: 'forwards' })))

  let done = false
  const end = () => {
    if (done) return
    done = true
    all.forEach((a) => a.cancel())
    skin.remove()
    panel.classList.remove('morphing')
  }
  return { main, skin, end }
}

// ref: raiz do popup (animada pelo useExit quando não há morph)
// source(): o botão de origem; pick: seletor do painel, se não for a própria raiz
export function useMorph(ref, { source, pick, up = false } = {}) {
  const exit = useRef(null) // de onde a saída começa

  useExit(ref, (ghost) => {
    ghost.querySelectorAll('.click-light').forEach((n) => n.remove())
    const from = exit.current
    const btn = from && source?.()
    if (!btn) return 0
    if (!reachable(btn)) { btn.style.opacity = ''; delete btn.dataset.morphUnder; return 0 }
    const panel = pick ? ghost.querySelector(pick) : ghost
    ghost.classList.add('morph-root', 'morph-leaving')
    // a cópia não recebe o mouse: mantém o fundo que a linha tinha
    const keep = panel.querySelector('[data-morph-keep]')
    if (keep) Object.assign(keep.style, { backgroundColor: from.keepBg, transition: 'none' })
    const full = rect(panel)
    const { main, skin, end } = play({ panel, source: btn, from: from.now || full, to: rect(btn), full, up, opening: false })
    const finish = () => {
      closing.delete(btn)
      const at = rect(skin)
      btn.style.opacity = ''
      delete btn.dataset.morphUnder
      ghost.remove()
      end()
      return at
    }
    closing.set(btn, finish)
    main.onfinish = finish
    return OUT_MS + 200 // só garantia: quem remove é o onfinish
  })

  useLayoutEffect(() => {
    const btn = source?.()
    exit.current = null
    if (!btn || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !reachable(btn)) return
    const start = closing.get(btn)?.() || rect(btn) // reaberto no meio da volta: segue dali
    const root = ref.current
    const panel = pick ? root.querySelector(pick) : root
    root.classList.add('morph-root')
    const full = rect(panel)
    let running = true
    const { main, skin, end } = play({ panel, source: btn, from: start, to: full, full, up, opening: true })
    main.onfinish = () => { running = false; end() }
    return () => {
      // fechado no meio da abertura: volta de onde parou
      const keep = panel.querySelector('[data-morph-keep]')
      exit.current = { now: running ? rect(skin) : null, keepBg: keep && getComputedStyle(keep).backgroundColor }
      end()
      btn.style.opacity = ''
      delete btn.dataset.morphUnder
    }
  }, [])
}
