import { TextSelection } from '@tiptap/pm/state'

// Caixa de seleção: arrastar o mouse a partir de um espaço vazio da página
// (margens, abaixo do texto) desenha um retângulo e seleciona os blocos que ele toca.
// A seleção é a mesma de arrastar sobre o texto: os blocos ficam marcados,
// a alça move todos juntos e Delete apaga.
const SKIP = 'button, a, input, textarea, select, label, [role="button"], .title-row, .note-head, .card-menu, .modal, #nova-drag-handle, .bubble-toolbar'
const START = 5 // px até virar caixa (antes disso é clique)
const EDGE = 48 // perto da borda, a página rola sozinha

const scroller = (el) => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return document.scrollingElement
}

export function marquee(editor, page) {
  const view = editor.view
  let start = null // { x, y, top } em coordenadas da página (com a rolagem)
  let box = null
  let last = null
  let raf = 0
  let area = null

  // vale começar aqui? fora do texto: na margem do editor ou fora dele
  const empty = (e) => {
    if (e.button !== 0 || !editor.isEditable || e.target.closest(SKIP)) return false
    const dom = view.dom
    if (!dom.contains(e.target)) return true
    if (e.target !== dom) return false // em cima de um bloco: é seleção de texto
    const r = dom.getBoundingClientRect()
    const pad = parseFloat(getComputedStyle(dom).paddingLeft) || 0
    return e.clientX < r.left + pad || e.clientX > r.right - 4
  }

  const blocks = (rect) => {
    const out = []
    view.state.doc.forEach((node, pos) => {
      const el = view.nodeDOM(pos)
      if (!(el instanceof Element)) return
      const b = el.getBoundingClientRect()
      if (b.bottom > rect.top && b.top < rect.bottom && b.right > rect.left && b.left < rect.right) out.push({ pos, end: pos + node.nodeSize })
    })
    return out
  }

  const draw = () => {
    if (!start || !last) return
    const top = area.scrollTop
    const y0 = start.y - (top - start.top)
    const rect = {
      left: Math.min(start.x, last.x),
      right: Math.max(start.x, last.x),
      top: Math.min(y0, last.y),
      bottom: Math.max(y0, last.y),
    }
    Object.assign(box.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.right - rect.left + 'px', height: rect.bottom - rect.top + 'px' })
    const hit = blocks(rect)
    const { doc } = view.state
    const tr = view.state.tr
    if (hit.length) {
      const sel = TextSelection.between(doc.resolve(hit[0].pos + 1), doc.resolve(hit.at(-1).end - 1))
      tr.setSelection(sel)
    } else tr.setSelection(TextSelection.create(doc, view.state.selection.from))
    view.dispatch(tr.setMeta('addToHistory', false))
  }

  // perto da borda de cima/baixo, rola a página e a caixa acompanha
  const tick = () => {
    raf = 0
    if (!box || !last) return
    const r = area === document.scrollingElement ? { top: 0, bottom: innerHeight } : area.getBoundingClientRect()
    const dy = last.y < r.top + EDGE ? -(r.top + EDGE - last.y) / 3 : last.y > r.bottom - EDGE ? (last.y - (r.bottom - EDGE)) / 3 : 0
    if (!dy) return
    area.scrollTop += dy
    draw()
    raf = requestAnimationFrame(tick)
  }

  const move = (e) => {
    last = { x: e.clientX, y: e.clientY }
    if (!box) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y + (area.scrollTop - start.top)) < START) return
      box = document.createElement('div')
      box.className = 'marquee-box'
      document.body.appendChild(box)
      document.body.classList.add('marqueeing')
      window.getSelection()?.removeAllRanges()
      view.focus()
    }
    e.preventDefault()
    draw()
    if (!raf) raf = requestAnimationFrame(tick)
  }

  const up = () => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up)
    cancelAnimationFrame(raf)
    raf = 0
    if (box) {
      box.remove()
      box = null
      document.body.classList.remove('marqueeing')
      // o clique que vem depois de soltar não pode mexer na seleção (ex.: a área abaixo da nota)
      const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true), 0)
      view.focus()
    }
    start = last = null
  }

  const down = (e) => {
    if (!empty(e)) return
    // fora do editor o navegador começaria a própria seleção de texto, que passaria por cima da caixa
    if (!view.dom.contains(e.target)) e.preventDefault()
    area = scroller(view.dom)
    start = { x: e.clientX, y: e.clientY, top: area.scrollTop }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  page.addEventListener('mousedown', down)
  return () => {
    page.removeEventListener('mousedown', down)
    up()
  }
}
