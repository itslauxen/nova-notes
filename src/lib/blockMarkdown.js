import { createNodeFromContent } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { Fragment, Slice } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'

// Um trecho da nota <-> Markdown. Item de lista vai e volta dentro da própria lista.
const ITEMS = new Set(['listItem', 'taskItem'])
const LISTS = new Set(['bulletList', 'orderedList', 'taskList'])
// guardados como HTML (com atributos próprios) ou frágeis demais para a IA reescrever
const NO_AI = new Set(['toggle', 'reminder', 'progressTracker', 'table', 'image'])

// O que a IA pode reescrever em from–to: { from, to, inline }, ou null.
// block: from–to já é um bloco inteiro (menu da alça); senão é uma seleção de texto.
export function aiTarget(doc, from, to, block) {
  let inline = false
  if (!block) {
    // seleção que só encosta na borda do bloco vizinho não conta com ele
    let $a = doc.resolve(from), $b = doc.resolve(to)
    if (!$a.sameParent($b) && $a.parentOffset === $a.parent.content.size) $a = Selection.near(doc.resolve($a.after()), 1).$from
    if (!$a.sameParent($b) && $b.parentOffset === 0) $b = Selection.near(doc.resolve($b.before()), -1).$to
    if ($a.pos >= $b.pos) return null
    inline = $a.sameParent($b) && $a.parent.inlineContent
    if (inline) {
      // os espaços das pontas ficam onde estão
      const text = doc.textBetween($a.pos, $b.pos, '', '￼')
      from = $a.pos + text.length - text.trimStart().length
      to = $b.pos - (text.length - text.trimEnd().length)
      return from < to ? { from, to, inline } : null
    }
    const range = $a.blockRange($b)
    if (!range || /^table/.test(range.parent.type.name)) return null
    from = range.start
    to = range.end
  }
  let ok = !!doc.textBetween(from, to, ' ').trim()
  doc.nodesBetween(from, to, (n, pos) => { if (pos >= from && NO_AI.has(n.type.name)) ok = false })
  return ok ? { from, to, inline } : null
}

export function rangeMarkdown(editor, { from, to, inline }) {
  const { doc, schema } = editor.state
  const $from = doc.resolve(from)
  let whole = doc.slice(from, to).content
  if (inline) whole = schema.nodes.paragraph.create(null, whole)
  else if (ITEMS.has($from.nodeAfter.type.name)) whole = $from.parent.type.create($from.parent.attrs, whole)
  return editor.storage.markdown.serializer.serialize(schema.nodes.doc.create(null, whole)).trim()
}

// Markdown -> blocos
function parse({ schema, storage }, md) {
  const made = createNodeFromContent(storage.markdown.parser.parse(md), schema)
  const nodes = []
  Fragment.from(made.type?.name === 'doc' ? made.content : made).forEach((n) => nodes.push(n.isInline ? schema.nodes.paragraph.create(null, n) : n))
  return nodes
}

// troca o trecho pelo Markdown recebido (um só desfazer) e devolve onde ele termina
export function replaceRange(editor, { from, to, inline }, md) {
  const { state, schema } = editor
  let nodes = parse(editor, md)
  if (inline) {
    const parts = []
    const $from = state.doc.resolve(from)
    for (const n of nodes) (n.isTextblock ? [n] : [...textblocks(n)]).forEach((b) => {
      if (parts.length) parts.push(schema.text(' '))
      b.forEach((c) => parts.push(c.mark(c.marks.filter((m) => $from.parent.type.allowsMarkType(m.type)))))
    })
    nodes = parts
  } else {
    const old = []
    state.doc.slice(from, to).content.forEach((n) => old.push(n))
    if (ITEMS.has(old[0].type.name)) {
      const { type } = old[0]
      const items = []
      const attrs = () => (old[items.length] || old.at(-1)).attrs
      for (const n of nodes) {
        if (LISTS.has(n.type.name)) n.forEach((li) => items.push(type.create(li.type === type ? li.attrs : attrs(), li.content)))
        else if (n.type.name === 'paragraph' || n.type.name === 'heading') items.push(type.create(attrs(), schema.nodes.paragraph.create(null, n.content)))
        else if (items.length) {
          // código, citação…: fica dentro do item anterior
          const last = items.pop()
          items.push(last.copy(last.content.addToEnd(n)))
        }
      }
      nodes = items
    }
  }
  if (!nodes.length) return from
  const content = Fragment.from(nodes)
  const tr = closeHistory(state.tr).replaceWith(from, to, content)
  tr.doc.check()
  editor.view.dispatch(tr)
  return from + content.size
}

// põe a resposta da IA no lugar de from–to: se é o parágrafo (ou item) inteiro, os blocos
// entram no lugar dele; no meio de um texto, o parágrafo se abre em volta
export function placeAnswer(editor, { from, to }, md) {
  const $from = editor.state.doc.resolve(from)
  const said = editor.state.doc.textBetween(from, to)
  if ($from.parent.type.name === 'paragraph' && $from.parent.textContent.trim() === said.trim()) {
    const item = $from.depth > 1 && ITEMS.has($from.node(-1).type.name) && $from.node(-1).childCount === 1
    const d = $from.depth - (item ? 1 : 0)
    return replaceRange(editor, { from: $from.before(d), to: $from.after(d) }, md)
  }
  const nodes = parse(editor, md)
  if (nodes.length < 2 && (!nodes[0] || nodes[0].isTextblock)) return replaceRange(editor, { from, to, inline: true }, md)
  const tr = closeHistory(editor.state.tr)
  tr.replaceRange(from, to, new Slice(Fragment.from(nodes), 0, 0))
  editor.view.dispatch(tr)
  return tr.mapping.map(to)
}

function* textblocks(node) {
  for (let i = 0; i < node.childCount; i++) {
    const c = node.child(i)
    if (c.isTextblock) yield c
    else yield* textblocks(c)
  }
}
