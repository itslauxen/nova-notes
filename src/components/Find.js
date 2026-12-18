import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Busca dentro da nota: marca todas as ocorrências e destaca a atual.
// Ignora maiúsculas e acentos, sem mudar o documento.
export const findKey = new PluginKey('find') // { query, index, hits: [{ from, to, title }] }

const fold = (s) => Array.from({ length: s.length }, (_, i) => s[i].normalize('NFD')[0].toLowerCase()[0] || s[i]).join('')

function search(doc, query) {
  const q = fold(query)
  const hits = []
  if (!q.trim()) return hits
  doc.descendants((node, pos) => {
    // o título do bloco recolhível é um campo, não texto do documento
    if (node.type.name === 'toggle' && fold(node.attrs.title || '').includes(q)) hits.push({ from: pos, to: pos + node.nodeSize, title: true })
    if (!node.isTextblock) return
    const text = fold(node.textBetween(0, node.content.size, '', '￼'))
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) hits.push({ from: pos + 1 + i, to: pos + 1 + i + q.length })
    return false
  })
  return hits
}

const EMPTY = { query: '', index: 0, hits: [] }

export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: findKey,
        state: {
          init: () => EMPTY,
          apply(tr, v) {
            const next = { ...v, ...tr.getMeta(findKey) }
            if (!next.query) return EMPTY
            if (next.query === v.query && !tr.docChanged) return next.index === v.index ? v : next
            const hits = search(tr.doc, next.query)
            return { query: next.query, hits, index: next.query === v.query ? Math.min(next.index, Math.max(0, hits.length - 1)) : 0 }
          },
        },
        props: {
          decorations(state) {
            const { hits, index } = findKey.getState(state)
            if (!hits.length) return null
            const all = hits.map((h, i) => {
              const cls = (h.title ? 'find-title' : 'find-hit') + (i === index ? ' now' : '')
              return h.title ? Decoration.node(h.from, h.to, { class: cls }) : Decoration.inline(h.from, h.to, { class: cls })
            })
            // ocorrência dentro de um bloco fechado: mostra o conteúdo sem mudar a nota
            const $at = state.doc.resolve(hits[index].from)
            for (let d = $at.depth; d > 0; d--)
              if ($at.node(d).type.name === 'toggle') all.push(Decoration.node($at.before(d), $at.after(d), { class: 'find-open' }))
            return DecorationSet.create(state.doc, all)
          },
        },
      }),
    ]
  },
})
