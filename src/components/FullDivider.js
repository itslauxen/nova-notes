import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Divisor sempre na largura toda da nota: dentro de lista, citação ou bloco
// recolhível ele anula o recuo de quem o contém (valores iguais aos do CSS).
const INDENT = { bulletList: '2em', orderedList: '2em', taskItem: '29px', toggle: '24px', blockquote: '17px' }

const build = (doc) => {
  const all = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'table') return false
    if (node.type.name !== 'horizontalRule') return !node.isTextblock
    const $pos = doc.resolve(pos)
    const sum = []
    for (let d = 1; d <= $pos.depth; d++) if (INDENT[$pos.node(d).type.name]) sum.push(INDENT[$pos.node(d).type.name])
    if (sum.length) all.push(Decoration.node(pos, pos + 1, { style: `--out: calc(${sum.join(' + ')})` }))
  })
  return DecorationSet.create(doc, all)
}

export const FullDivider = Extension.create({
  name: 'fullDivider',
  addProseMirrorPlugins() {
    const key = new PluginKey('fullDivider')
    return [
      new Plugin({
        key,
        state: { init: (_, s) => build(s.doc), apply: (tr, v) => (tr.docChanged ? build(tr.doc) : v) },
        props: { decorations: (s) => key.getState(s) },
      }),
    ]
  },
})
