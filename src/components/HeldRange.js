import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Um trecho destacado que acompanha as edições da nota: a seleção enquanto o
// painel tem o foco (held) e o que a IA está reescrevendo (ai-busy, ai-new).
const key = new PluginKey('heldRange')

export const heldRange = (editor) => key.getState(editor.state)
export function holdRange(editor, range) {
  if (editor.isDestroyed || (!range && !heldRange(editor))) return
  editor.view.dispatch(editor.state.tr.setMeta(key, range || false).setMeta('addToHistory', false))
}

export const HeldRange = Extension.create({
  name: 'heldRange',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: () => null,
          apply(tr, v) {
            const set = tr.getMeta(key)
            if (set !== undefined) return set || null
            if (!v || !tr.docChanged) return v
            const from = tr.mapping.map(v.from, 1)
            return { ...v, from, to: Math.max(from, tr.mapping.map(v.to, -1)) }
          },
        },
        props: {
          decorations(state) {
            const v = key.getState(state)
            return v && v.to > v.from ? DecorationSet.create(state.doc, [Decoration.inline(v.from, v.to, { class: v.cls })]) : null
          },
        },
      }),
    ]
  },
})
