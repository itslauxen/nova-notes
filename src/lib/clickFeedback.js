// Retorno visual de clique da sidebar. Roda por elemento.animate(), então repete
// a cada clique, inclusive no item que já está selecionado.
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'

// só o ícone se mexe, e sem mola: texto que escala ou quica parece tremer
const KICKS = {
  press: [{ transform: 'none' }, { transform: 'scale(0.84)', offset: 0.3 }, { transform: 'none' }],
  turn: [{ transform: 'none' }, { transform: 'rotate(90deg)' }],
}

export function clickFeedback(e) {
  const el = e.target.closest('.nav-add, .nav-caret, .nav-item, .icon-btn, .user-btn')
  // pequenos demais para a luz
  if (el) react(el, e, !el.matches('.nav-add, .nav-caret'))
}

export function react(el, e, light = true) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const kick = el.dataset.kick || 'press'
  el.querySelector('.emoji, .user-avatar, svg')?.animate(KICKS[kick], { duration: 340, easing: kick === 'turn' ? OUT : 'ease-in-out' })
  if (!light) return

  // luz que se espalha do ponto do clique (pelo teclado, do centro)
  const r = el.getBoundingClientRect()
  const x = e.detail ? e.clientX - r.left : r.width / 2
  const y = e.detail ? e.clientY - r.top : r.height / 2
  const size = 2.8 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))
  const clip = document.createElement('span')
  clip.className = 'click-light'
  clip.setAttribute('aria-hidden', 'true')
  const dot = clip.appendChild(document.createElement('span'))
  dot.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`
  el.appendChild(clip)
  dot.animate([{ transform: 'scale(0.08)', opacity: 1 }, { opacity: 0.8, offset: 0.35 }, { transform: 'scale(1)', opacity: 0 }], { duration: 620, easing: OUT, fill: 'forwards' })
    .finished.catch(() => {}).then(() => clip.remove())
}
