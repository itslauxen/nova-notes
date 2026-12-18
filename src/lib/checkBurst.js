// "Marcar com estouro" (do Nova Lab): a caixa salta, o ✓ se desenha e solta
// partículas. Roda só quando a pessoa marca, e não altera o DOM do editor.
const SPRING = 'linear(0, 0.093, 0.316, 0.591, 0.855, 1.064, 1.199, 1.259, 1.255, 1.208, 1.139, 1.066, 1.004, 0.96, 0.936, 0.931, 0.939, 0.955, 0.975, 0.993, 1.006, 1.015, 1.018, 1.017, 1.014, 1.009, 1.004, 1, 0.997, 0.995, 0.995, 1)'
const SPRING_MS = 696
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'

export function checkBurst(box) {
  if (!box || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  box.animate([{ transform: 'scale(0.6)' }, { transform: 'none' }], { duration: SPRING_MS, easing: SPRING })
  // perna curta do ✓, depois a longa
  box.animate(
    [{ clipPath: 'inset(calc(100% - 2px) 100% 0 0)' }, { clipPath: 'inset(calc(100% - 2px) 0 0 0)', offset: 0.35 }, { clipPath: 'inset(0)' }],
    { duration: 240, delay: 60, easing: OUT, fill: 'backwards', pseudoElement: '::after' },
  )
  const r = box.getBoundingClientRect()
  const dots = document.createElement('div')
  dots.className = 'check-dots'
  dots.setAttribute('aria-hidden', 'true')
  dots.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px`
  for (let i = 0; i < 8; i++) {
    const turn = `rotate(${i * 45}deg)`
    dots.appendChild(document.createElement('i')).animate(
      [
        { opacity: 1, transform: `${turn} translateY(-7px)` },
        { opacity: 1, offset: 0.6 },
        { opacity: 0, transform: `${turn} translateY(-29px) scale(0.3)` },
      ],
      { duration: 520, easing: OUT, fill: 'forwards' },
    )
  }
  document.body.appendChild(dots)
  setTimeout(() => dots.remove(), 560)
}
