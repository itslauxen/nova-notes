import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

// Abre espaço na nota para o campo da IA (AiAsk), que fica por cima, fora do editor: a
// linha vazia do cursor cresce até a altura dele; numa linha com texto, o espaço vem embaixo.
const key = new PluginKey('aiSlot') // null | { pos, h }

export const aiSlot = (editor) => key.getState(editor.state)
export function setAiSlot(editor, slot) {
  if (editor.isDestroyed || (!slot && !aiSlot(editor))) return
  editor.view.dispatch(editor.state.tr.setMeta(key, slot || false).setMeta('addToHistory', false))
}

// onde o campo deve ficar, em coordenadas da tela
export function slotRect(editor) {
  const $p = editor.state.doc.resolve(aiSlot(editor).pos)
  const r = editor.view.nodeDOM($p.before())?.getBoundingClientRect()
  return r && { left: r.left, width: r.width, top: $p.parent.content.size ? r.bottom + 6 : r.top }
}

export const AiSlot = Extension.create({
  name: 'aiSlot',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: () => null,
          apply(tr, v) {
            const set = tr.getMeta(key)
            if (set !== undefined) return set || null
            return v && tr.docChanged ? { ...v, pos: tr.mapping.map(v.pos) } : v
          },
        },
        props: {
          decorations(state) {
            const v = key.getState(state)
            const $p = v && state.doc.resolve(v.pos)
            if (!$p?.parent.isTextblock) return null
            const style = $p.parent.content.size ? `margin-bottom:${v.h + 12}px` : `height:${v.h}px`
            return DecorationSet.create(state.doc, [Decoration.node($p.before(), $p.after(), { class: 'ai-slot', style })])
          },
        },
      }),
    ]
  },
})
