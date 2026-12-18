import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Fragment } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Reordenar blocos pela alça: quem anda é o próprio bloco e os outros abrem
// espaço. Durante o arrasto nada muda no documento: tudo é element.animate()
// (que o ProseMirror não enxerga como edição). O bloco só troca de lugar ao soltar.
const LISTS = new Set(['bulletList', 'orderedList', 'taskList'])
const ITEMS = new Set(['listItem', 'taskItem'])
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const HANDLE_W = 26

const key = new PluginKey('blockDrag') // null | { from, to }
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// blocos que se movem sozinhos. O 1º parágrafo de um item é o próprio item, e
// uma lista se move item a item; dentro de tabela nada se move.
function isUnit(node, parent, index) {
  if (LISTS.has(node.type.name)) return false
  const p = parent.type.name
  if (p === 'doc' || p === 'toggle' || LISTS.has(p)) return true
  return (p === 'blockquote' || ITEMS.has(p)) && index > 0
}
const opens = (node) =>
  LISTS.has(node.type.name) || ITEMS.has(node.type.name) || node.type.name === 'blockquote' || (node.type.name === 'toggle' && node.attrs.open)

// todos os blocos, na ordem em que aparecem na tela
function collect(view) {
  const list = []
  const walk = (parent, start, up) =>
    parent.forEach((node, offset, index) => {
      const pos = start + offset
      let own = up
      if (isUnit(node, parent, index)) {
        const el = view.nodeDOM(pos)
        if (el?.getBoundingClientRect) list.push((own = { pos, end: pos + node.nodeSize, node, el, up, rect: el.getBoundingClientRect() }))
      }
      if (opens(node)) walk(node, pos + 1, own)
    })
  walk(view.state.doc, 0, null)
  return list
}

// bloco sob um ponto da tela
function unitAt(view, x, y) {
  const hit = document.elementsFromPoint(x, y).find((el) => el !== view.dom && view.dom.contains(el))
  for (let el = hit; el && el !== view.dom; el = el.parentElement) {
    const desc = el.pmViewDesc
    if (!desc?.node?.isBlock || desc.dom !== el) continue
    const $pos = view.state.doc.resolve(desc.posBefore)
    if (isUnit(desc.node, $pos.parent, $pos.index())) return { el, node: desc.node, from: $pos.pos, to: $pos.pos + desc.node.nodeSize }
  }
  return null
}

// o que entra em $pos para os blocos caberem ali (item vira tarefa, parágrafo
// vira item…), ou null se não cabem
function fit(nodes, $pos, list) {
  const parent = $pos.parent
  const schema = parent.type.schema
  if (LISTS.has(parent.type.name)) {
    const item = parent.type.name === 'taskList' ? schema.nodes.taskItem : schema.nodes.listItem
    const out = nodes.map((n) => {
      if (n.type === item) return n
      if (ITEMS.has(n.type.name)) return item.create(null, n.content)
      return n.type.name === 'paragraph' ? item.create(null, n) : null
    })
    return out.every(Boolean) ? { content: Fragment.from(out), inner: nodes[0].type === item || ITEMS.has(nodes[0].type.name) ? 0 : 1 } : null
  }
  if (ITEMS.has(parent.type.name) && nodes.some((n) => n.type.name === 'table')) return null
  let out = nodes
  let inner = 0
  if (ITEMS.has(nodes[0].type.name)) {
    // sair da lista cria outra lista; colada numa existente, o certo é entrar nela
    if ([$pos.nodeBefore, $pos.nodeAfter].some((n) => n && LISTS.has(n.type.name))) return null
    out = [list.type.create(list.attrs, nodes)]
    inner = 1
  }
  const i = $pos.index()
  return out.every((n) => parent.canReplaceWith(i, i, n.type)) ? { content: Fragment.from(out), inner } : null
}

function scroller(el) {
  for (let n = el.parentElement; n; n = n.parentElement)
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n
  return document.scrollingElement
}

// desloca cada bloco de um tanto absoluto; o que está dentro de outro desconta o dele
const relative = (u, shift) => {
  const a = shift(u), b = u.up ? shift(u.up) : { x: 0, y: 0 }
  return { x: a.x - b.x, y: a.y - b.y }
}

function startDrag(view, handle, unit, e0) {
  const { doc, selection } = view.state
  let { from, to } = unit
  // seleção de vários blocos: vão todos juntos
  const range = !selection.empty && selection.$from.blockRange(selection.$to)
  if (range && range.endIndex - range.startIndex > 1 && from >= range.start && to <= range.end && (range.parent.type.name === 'doc' || opens(range.parent)) && !ITEMS.has(range.parent.type.name))
    [from, to] = [range.start, range.end]

  const $from = doc.resolve(from)
  const list = $from.parent
  const nodes = []
  doc.slice(from, to).content.forEach((n) => nodes.push(n))

  view.dispatch(view.state.tr.setMeta(key, { from, to }).setMeta('addToHistory', false))

  const all = collect(view)
  const rest = all.filter((u) => u.pos < from || u.pos >= to)
  const k = rest.filter((u) => u.pos < from).length
  const first = all.find((u) => u.pos >= from && u.pos < to)
  const movers = []
  nodes.reduce((pos, n) => (movers.push(view.nodeDOM(pos)), pos + n.nodeSize), from)
  const box = movers[0].getBoundingClientRect()
  const foot = movers[movers.length - 1].getBoundingClientRect().bottom
  const size = rest[k] ? rest[k].rect.top - box.top : foot - box.top + 12

  // ---- espaços onde o bloco pode cair
  const gaps = []
  const last = rest.length - 1
  const spare = rest[last] && !rest[last].up && rest[last].node.type.name === 'paragraph' && !rest[last].node.content.size // linha vazia do fim
  for (let j = 0; j <= rest.length; j++) {
    if (j > last && spare && j !== k) break
    const prev = rest[j - 1], next = rest[j]
    const spots = j === k ? [{ pos: from, left: box.left, stay: true, cost: 0 }] : []
    const add = (pos, left) => {
      if ((pos >= from && pos <= to) || spots.some((s) => s.pos === pos)) return
      const put = fit(nodes, doc.resolve(pos), list)
      if (put) spots.push({ pos, left, put, cost: put.content.firstChild.type === nodes[0].type ? 0 : 4 })
    }
    const left = (pos) => view.nodeDOM(pos).getBoundingClientRect().left
    if (next) {
      let p = next.pos
      add(p, next.rect.left)
      for (;;) {
        const $p = doc.resolve(p === to ? from : p)
        if ($p.parentOffset || !LISTS.has($p.parent.type.name)) break
        add((p = $p.before()), left(p))
      }
    }
    if (prev && !(next && next.pos < prev.end)) {
      let p = prev.end
      add(p, prev.rect.left)
      if (ITEMS.has(prev.node.type.name) && !ITEMS.has(nodes[0].type.name) && nodes[0].type.name !== 'paragraph') add(p - 1, prev.rect.left + 24)
      for (;;) {
        const $p = doc.resolve(p === from ? to : p)
        if (!$p.depth || $p.parentOffset !== $p.parent.content.size) break
        const start = $p.before()
        add((p = $p.after()), left(start))
      }
    }
    if (!spots.length) continue
    const y = j === k ? box.top : next ? next.rect.top - (j > k ? size : 0) : rest[last].rect.bottom - (j > k ? size : 0)
    gaps.push({ j, y, spots })
  }

  // ---- movimento
  const area = scroller(view.dom)
  const scroll0 = area.scrollTop
  const running = new Map() // elemento -> animação que segura o deslocamento
  const at = { x: 0, y: 0 }
  let mouse = { x: e0.clientX, y: e0.clientY }
  let gap = gaps.find((g) => g.j === k)
  let spot = gap.spots[0]
  let raf = 0
  const shiftOf = (g) => (u) => {
    const i = rest.indexOf(u)
    return { x: 0, y: i >= k && i < g.j ? -size : i < k && i >= g.j ? size : 0 }
  }
  const hold = (el, x, y, duration) => {
    const now = running.get(el)
    const a = el.animate(
      duration ? [{ transform: getComputedStyle(el).transform }, { transform: `translate(${x}px, ${y}px)` }] : [{ transform: `translate(${x}px, ${y}px)` }, { transform: `translate(${x}px, ${y}px)` }],
      { duration: duration || 1, easing: EASE, fill: 'forwards' },
    )
    now?.cancel()
    running.set(el, a)
  }
  const open = (g) => {
    const was = shiftOf(gap), is = shiftOf(g)
    gap = g
    for (const u of rest) {
      const a = relative(u, was), b = relative(u, is)
      if (a.y !== b.y) hold(u.el, 0, b.y, calm() ? 0 : 260)
    }
  }
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const r = area.getBoundingClientRect()
    const edge = 72
    const pull = Math.min(0, mouse.y - r.top - edge) + Math.max(0, mouse.y - r.bottom + edge)
    if (pull) area.scrollTop += Math.max(-18, Math.min(18, (pull / edge) * 18))

    const dx = mouse.x - e0.clientX
    at.y = mouse.y - e0.clientY + area.scrollTop - scroll0
    const top = box.top + at.y
    const near = gaps.reduce((a, b) => (Math.abs(b.y - top) < Math.abs(a.y - top) ? b : a))
    if (near !== gap) open(near)
    const cost = (s) => Math.abs(s.left - box.left - dx) + s.cost
    spot = gap.spots.reduce((a, b) => (cost(b) < cost(a) ? b : a))
    // na horizontal, encaixa no recuo em que vai cair
    at.x += (spot.left - box.left - at.x) * 0.25
    const up = first?.up ? shiftOf(gap)(first.up) : { y: 0 }
    movers.forEach((el) => hold(el, at.x, at.y - up.y))
    handle.style.transform = `translate(${at.x}px, ${mouse.y - e0.clientY}px)`
  }
  raf = requestAnimationFrame(frame)

  // ---- fim: grava a troca e leva cada bloco de onde estava até o lugar definitivo
  const finish = (commit) => {
    cancelAnimationFrame(raf)
    handle.style.transform = ''
    const seen = new Map(collect(view).map((u) => [u.pos, u.rect]))
    const tr = view.state.tr.setMeta(key, null)
    const moves = commit && !spot.stay
    let landed = from
    if (moves) {
      let a = from, b = to
      for (let $a = doc.resolve(a); $a.depth && b - a === $a.parent.content.size && $a.parent.type.name !== 'toggle'; $a = doc.resolve(a)) [a, b] = [$a.before(), $a.after()]
      const $a = doc.resolve(a)
      if ($a.depth && b - a === $a.parent.content.size) tr.replaceWith(a, b, doc.type.schema.nodes.paragraph.create())
      else tr.delete(a, b)
      const pos = tr.mapping.map(spot.pos)
      tr.insert(pos, spot.put.content)
      landed = pos + spot.put.inner
      const sel = view.state.selection
      if (sel.from >= from && sel.to <= to)
        try { tr.setSelection(TextSelection.create(tr.doc, sel.anchor - from + landed, sel.head - from + landed)) } catch {}
    } else tr.setMeta('addToHistory', false)
    running.forEach((a) => a.cancel())
    view.dispatch(tr)
    if (moves) view.focus() // ⌘Z logo depois de soltar desfaz a troca
    if (calm()) return

    const before = new Map() // posição nova -> onde o bloco estava na tela
    seen.forEach((r, pos) => before.set(pos >= from && pos < to ? pos - from + landed : tr.mapping.map(pos, 1), r))
    // blocos movidos que não são unidades (uma lista inteira selecionada) seguem pelos itens
    const now = collect(view)
    const off = (u) => {
      const r = before.get(u.pos)
      return r ? { x: r.left - u.rect.left, y: r.top - u.rect.top } : u.up ? off(u.up) : { x: 0, y: 0 }
    }
    for (const u of now) {
      const d = relative(u, off)
      if (Math.abs(d.x) + Math.abs(d.y) > 0.5) u.el.animate([{ transform: `translate(${d.x}px, ${d.y}px)` }, { transform: 'none' }], { duration: 280, easing: EASE })
    }
  }
  // solta tudo sem gravar (view destruída no meio, ou um erro)
  const drop = () => {
    cancelAnimationFrame(raf)
    handle.style.transform = ''
    running.forEach((a) => a.cancel())
  }
  return { move: (e) => { mouse = { x: e.clientX, y: e.clientY } }, finish, drop, doc }
}

function controller(view, handle) {
  let unit = null // bloco da alça
  let press = null // { e } | { drag }
  let dragged = false
  const hide = () => handle.classList.add('hide')

  // rede de segurança: nenhum erro pode deixar a nota presa no modo de arrasto
  const free = () => { if (key.getState(view.state)) view.dispatch(view.state.tr.setMeta(key, null).setMeta('addToHistory', false)) }

  const onMove = (e) => {
    if (press && !e.buttons) stop(true) // soltou o botão sem o navegador avisar
    if (press || !view.editable || e.buttons || handle.classList.contains('on')) return
    free()
    // no vão entre dois blocos vale o mais próximo
    const over = e.clientX + 50 + HANDLE_W
    const found = unitAt(view, over, e.clientY) || unitAt(view, e.clientX, e.clientY) || unitAt(view, over, e.clientY - 12) || unitAt(view, over, e.clientY + 12)
    if (!found) return
    unit = found
    const css = getComputedStyle(found.el)
    const line = parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.2
    const r = found.el.getBoundingClientRect()
    const marker = found.node.type.name === 'listItem' ? HANDLE_W : 0
    const top = found.node.type.name === 'horizontalRule' ? r.top - 13 : r.top + (line - 24) / 2 + parseFloat(css.paddingTop)
    handle.style.left = r.left - marker - HANDLE_W + 'px'
    // bloco alto com o começo fora da tela: a alça fica na parte visível
    const head = scroller(view.dom).getBoundingClientRect().top + 60
    handle.style.top = Math.max(top, Math.min(head, r.bottom - 28)) + 'px'
    handle.classList.remove('hide')
  }
  const stop = (commit) => {
    const drag = press?.drag
    press = null
    document.documentElement.classList.remove('block-dragging')
    if (!drag) return
    hide()
    // o documento mudou no meio (outra aba, por exemplo): não grava por cima
    try { drag.finish(commit && view.state.doc === drag.doc) } finally { drag.drop(); free() }
  }
  const onDown = (e) => {
    if (e.button || !unit || !view.editable) return
    e.preventDefault() // a seleção e o foco ficam onde estão
    handle.setPointerCapture(e.pointerId)
    press = { e }
    dragged = false
  }
  const onDrag = (e) => {
    if (!press) return
    if (!press.drag) {
      if (Math.hypot(e.clientX - press.e.clientX, e.clientY - press.e.clientY) < 4) return
      const doc = view.state.doc
      // por conteúdo: o ProseMirror reaproveita o DOM (e o nó antigo) de blocos iguais
      if (!doc.nodeAt(unit.from)?.eq(unit.node)) { press = null; return }
      dragged = true
      window.dispatchEvent(new CustomEvent('nova:block-menu', { detail: null }))
      try { press.drag = startDrag(view, handle, unit, press.e) } catch (err) { press = null; free(); throw err }
      document.documentElement.classList.add('block-dragging')
    }
    press.drag.move(e)
  }
  const onUp = () => {
    if (!press) return
    stop(true)
  }
  // o clique que o navegador manda depois de um arrasto não abre o menu do bloco
  const onClick = () => {
    if (dragged || !unit) return
    const r = handle.getBoundingClientRect()
    window.dispatchEvent(new CustomEvent('nova:block-menu', { detail: { from: unit.from, to: unit.to, left: r.left, right: r.right, top: r.top } }))
  }
  const onCancel = () => stop(false)
  const onKey = (e) => {
    if (e.key !== 'Escape' || !press?.drag) return
    e.preventDefault()
    e.stopPropagation()
    stop(false)
  }
  const on = [
    [view.dom, 'mousemove', onMove], [view.dom, 'wheel', () => !press && hide()], [view.dom, 'keydown', () => !press && hide()],
    [handle, 'pointerdown', onDown], [handle, 'click', onClick],
    // na janela: se a alça perder a captura do mouse, o soltar não se perde
    [window, 'pointermove', onDrag], [window, 'pointerup', onUp], [window, 'pointercancel', onCancel],
    [window, 'blur', onCancel],
  ]
  on.forEach(([el, name, fn]) => el.addEventListener(name, fn, { passive: name === 'wheel' }))
  window.addEventListener('keydown', onKey, true)
  return () => {
    press?.drag?.drop()
    press = null
    document.documentElement.classList.remove('block-dragging')
    on.forEach(([el, name, fn]) => el.removeEventListener(name, fn))
    window.removeEventListener('keydown', onKey, true)
  }
}

export const BlockDrag = Extension.create({
  name: 'blockDrag',
  addOptions() {
    return { handle: null }
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: () => null,
          apply(tr, v) {
            const meta = tr.getMeta(key)
            if (meta !== undefined) return meta
            return v && tr.docChanged ? { from: tr.mapping.map(v.from), to: tr.mapping.map(v.to) } : v
          },
        },
        view: (view) => ({ destroy: controller(view, this.options.handle()) }),
        props: {
          attributes: (state) => (key.getState(state) ? { class: 'reordering' } : null),
          // o bloco em movimento (e quem o contém) passa por cima dos outros
          decorations(state) {
            const v = key.getState(state)
            if (!v) return null
            const all = []
            state.doc.nodesBetween(v.from, v.to, (node, pos, parent) => {
              if (pos >= v.from && pos + node.nodeSize <= v.to) {
                all.push(Decoration.node(pos, pos + node.nodeSize, { class: 'block-moving' }))
                return false
              }
              if (node.isBlock && parent) all.push(Decoration.node(pos, pos + node.nodeSize, { class: 'block-above' }))
            })
            return DecorationSet.create(state.doc, all)
          },
        },
      }),
    ]
  },
})
