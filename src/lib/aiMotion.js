// Movimento do que entra na nota: o item do menu "/" que voa até o texto e os
// blocos que chegam. Usa elemento.animate(), que não altera o DOM do editor.
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// blocos de primeiro nível entre from e to sobem em sequência
export function revealBlocks(view, from, to, delay = 0) {
  if (calm()) return
  let i = 0
  view.state.doc.forEach((node, pos) => {
    if (pos + node.nodeSize < from || pos > to) return
    const el = view.nodeDOM(pos)
    el?.animate?.(
      [{ opacity: 0, transform: 'translateY(10px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
      { duration: 460, delay: delay + Math.min(i++, 14) * 55, easing: OUT, fill: 'backwards' },
    )
  })
}

// prepara o voo antes de o menu sumir; chamar o retorno depois de aplicar o bloco
export function flyFrom(item) {
  if (!item || calm()) return () => {}
  const r = item.getBoundingClientRect()
  const chip = document.createElement('div')
  chip.className = 'slash-fly'
  chip.setAttribute('aria-hidden', 'true')
  chip.append(...[...item.querySelectorAll('.slash-ico, .slash-t')].map((n) => n.cloneNode(true)))
  chip.style.cssText = `left:${r.left}px;top:${r.top}px;height:${r.height}px`
  return (view) => {
    let at
    try { at = view.coordsAtPos(view.state.selection.from) } catch { return }
    document.body.appendChild(chip)
    const dx = at.left - r.left - 4, dy = (at.top + at.bottom) / 2 - r.top - r.height / 2
    chip.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx * 0.55 + 10}px, ${dy * 0.5}px) scale(1.04)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.7)`, opacity: 0 },
      ],
      { duration: 360, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' },
    ).finished.catch(() => {}).then(() => chip.remove())
    revealBlocks(view, view.state.selection.from, view.state.selection.from, 190)
  }
}
