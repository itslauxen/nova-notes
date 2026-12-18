import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import { FileText, LayoutList, Minimize2 } from 'lucide-react'
import { checklistOf, noteById, useNote } from '../lib/noteIndex'
import { translate } from '../lib/i18n'
import { useLang } from '../context/LanguageContext'

// Menção de outra página: sempre com o título e o emoji atuais dela.
// No Markdown continua um link comum, [Título](/note/<id>), que o iOS e o MCP entendem;
// "?view=card" guarda que ela aparece como resumo dos checks.
const ID = /^\/note\/([\w-]+)(\?view=card)?$/

function MentionView({ node, updateAttributes, editor, selected }) {
  const { t } = useLang()
  const { id, title, view } = node.attrs
  const note = useNote(id)
  const name = note?.title?.trim() || title || t('common.untitled')
  const checks = note && checklistOf(note.content)
  const card = view === 'card' && checks
  const edit = editor.isEditable
  const flip = (e) => {
    e.preventDefault()
    e.stopPropagation()
    updateAttributes({ view: card ? null : 'card' })
  }

  if (!card)
    return (
      <NodeViewWrapper as="span" className={'page-mention' + (selected ? ' selected' : '') + (note ? '' : ' missing')}>
        <a href={`/note/${id}`} draggable={false} contentEditable={false}>
          <span className="pm-emoji">{note?.emoji || <FileText size={13} />}</span>
          <span className="pm-title">{name}</span>
        </a>
        {edit && checks && (
          <button className="pm-flip" contentEditable={false} onMouseDown={flip} title={t('mention.asCard')} aria-label={t('mention.asCard')}>
            <LayoutList size={12} />
          </button>
        )}
      </NodeViewWrapper>
    )

  const done = checks.filter((c) => c.done).length
  const left = checks.filter((c) => !c.done)
  return (
    <NodeViewWrapper as="span" className={'page-mention as-card' + (selected ? ' selected' : '')}>
      <a href={`/note/${id}`} draggable={false} contentEditable={false}>
        <span className="pm-head">
          <span className="pm-emoji">{note.emoji || <FileText size={15} />}</span>
          <span className="pm-title">{name}</span>
          <span className="pm-count">{t('mention.progress', { done, total: checks.length })}</span>
        </span>
        <span className="pm-bar"><span style={{ width: `${(done / checks.length) * 100}%` }} /></span>
        {left.length > 0 ? (
          <span className="pm-left">
            {left.slice(0, 3).map((c, i) => <span key={i}>{c.text || '—'}</span>)}
            {left.length > 3 && <small>{t('mention.more', { n: left.length - 3 })}</small>}
          </span>
        ) : (
          <span className="pm-all">{t('mention.allDone')}</span>
        )}
      </a>
      {edit && (
        <button className="pm-flip" contentEditable={false} onMouseDown={flip} title={t('mention.asLink')} aria-label={t('mention.asLink')}>
          <Minimize2 size={12} />
        </button>
      )}
    </NodeViewWrapper>
  )
}

const esc = (s) => String(s).replace(/[[\]\\]/g, (c) => '\\' + c)
const lang = () => { try { return localStorage.getItem('nova-lang') || 'pt' } catch { return 'pt' } }

export const PageMention = Node.create({
  name: 'pageMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      id: { default: null },
      title: { default: '' }, // o título no momento em que foi salvo (para quem não acha a nota)
      view: { default: null },
    }
  },

  parseHTML() {
    return [{
      tag: 'a[href^="/note/"]',
      priority: 1000, // antes do link comum
      getAttrs: (el) => {
        const m = ID.exec(el.getAttribute('href') || '')
        return m ? { id: m[1], title: el.textContent.trim(), view: m[2] ? 'card' : null } : false
      },
    }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { href: `/note/${node.attrs.id}${node.attrs.view ? '?view=card' : ''}` }), node.attrs.title]
  },

  renderText({ node }) {
    return noteById(node.attrs.id)?.title || node.attrs.title
  },

  addNodeView() {
    return ReactNodeViewRenderer(MentionView)
  },

  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          const title = noteById(node.attrs.id)?.title?.trim() || node.attrs.title || translate(lang(), 'common.untitled')
          state.write(`[${esc(title)}](/note/${node.attrs.id}${node.attrs.view ? '?view=card' : ''})`)
        },
        parse: {},
      },
    }
  },
})
