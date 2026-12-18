import { useEffect, useState } from 'react'
import { Trash2, Type, Heading1, Heading2, Heading3, List, ListChecks, Quote, Code, Sparkles, SpellCheck, FoldVertical, UnfoldVertical, Bold, Italic, Underline, Link2 } from 'lucide-react'
import { TextSelection } from '@tiptap/pm/state'
import { useLang } from '../context/LanguageContext'
import { aiTarget } from '../lib/blockMarkdown'
import { heldRange, holdRange } from './HeldRange'
import Menu from './Menu'

// opções de "transformar em" (usa clearNodes pra normalizar antes de aplicar,
// então um to-do vira h1, um h1 vira lista, etc.)
const TRANSFORMS = [
  { labelKey: 'slash.text', Icon: Type, apply: (c) => c.clearNodes().run() },
  { labelKey: 'slash.h1', Icon: Heading1, apply: (c) => c.clearNodes().setNode('heading', { level: 1 }).run() },
  { labelKey: 'slash.h2', Icon: Heading2, apply: (c) => c.clearNodes().setNode('heading', { level: 2 }).run() },
  { labelKey: 'slash.h3', Icon: Heading3, apply: (c) => c.clearNodes().setNode('heading', { level: 3 }).run() },
  { labelKey: 'slash.list', Icon: List, apply: (c) => c.clearNodes().toggleBulletList().run() },
  { labelKey: 'slash.todo', Icon: ListChecks, apply: (c) => c.clearNodes().toggleTaskList().run() },
  { labelKey: 'slash.quote', Icon: Quote, apply: (c) => c.clearNodes().toggleBlockquote().run() },
  { labelKey: 'slash.code', Icon: Code, apply: (c) => c.clearNodes().toggleCodeBlock().run() },
]
const AI = [
  { labelKey: 'block.aiImprove', Icon: Sparkles, ask: 'Melhore a clareza e a fluidez do texto, sem mudar o sentido.' },
  { labelKey: 'block.aiFix', Icon: SpellCheck, ask: 'Corrija ortografia, gramática e pontuação, sem mudar o estilo nem as palavras certas.' },
  { labelKey: 'block.aiShort', Icon: FoldVertical, ask: 'Deixe mais curto e direto, mantendo o essencial.' },
  { labelKey: 'block.aiLong', Icon: UnfoldVertical, ask: 'Desenvolva com mais detalhes úteis, sem inventar fatos.' },
]
const WIDTH = 264

// negrito, itálico…: os mesmos na barra da seleção e no painel
export const FORMATS = [
  { mark: 'bold', labelKey: 'editor.bold', Icon: Bold, run: (c) => c.toggleBold() },
  { mark: 'italic', labelKey: 'editor.italic', Icon: Italic, run: (c) => c.toggleItalic() },
  { mark: 'underline', labelKey: 'editor.underline', Icon: Underline, run: (c) => c.toggleUnderline() },
]
export const toHref = (v) => (/^\w+:/.test(v) ? v : 'https://' + v)

// Formatação de um trecho que não está selecionado (o bloco da alça).
function FormatRow({ editor, from, to }) {
  const { t } = useLang()
  const [link, setLink] = useState(null) // endereço em edição, ou null
  const [, redraw] = useState(0)
  const { state, schema } = editor
  const texts = []
  state.doc.nodesBetween(from, to, (n, _p, parent) => { if (n.isText && parent.type.spec.marks !== '') texts.push(n) })
  if (!texts.length) return null

  const find = (name) => texts.map((n) => n.marks.find((m) => m.type.name === name))
  const on = (name) => find(name).every(Boolean)
  const apply = (name, attrs) => {
    const type = schema.marks[name]
    const tr = state.tr.removeMark(from, to, type)
    editor.view.dispatch(attrs ? tr.addMark(from, to, type.create(attrs)) : tr)
    redraw((n) => n + 1)
  }
  if (link !== null)
    return (
      <form className="block-ask" onSubmit={(e) => { e.preventDefault(); apply('link', link.trim() && { href: toHref(link.trim()) }); setLink(null) }}>
        <Link2 size={14} />
        <input autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('editor.pasteLink')} aria-label={t('editor.pasteLink')} />
      </form>
    )
  return (
    <div className="block-format">
      {FORMATS.map(({ mark, labelKey, Icon }) => (
        <button key={mark} className={on(mark) ? 'on' : ''} title={t(labelKey)} aria-label={t(labelKey)} aria-pressed={on(mark)} onClick={() => apply(mark, !on(mark) && {})}>
          <Icon size={16} />
        </button>
      ))}
      <button className={on('link') ? 'on' : ''} title={t('editor.link')} aria-label={t('editor.link')} aria-pressed={on('link')} onClick={() => setLink(find('link').find(Boolean)?.attrs.href || '')}>
        <Link2 size={16} />
      </button>
    </div>
  )
}

// Painel de edição, o mesmo na alça do bloco e na seleção de texto (menu.sel, que já
// tem a formatação na barra): editar com IA, transformar ou excluir.
// menu: { from, to, left, right, top, sel?, bottom? }
export default function BlockHandleMenu({ editor, menu, setMenu, onAskAi }) {
  const { t } = useLang()
  const [ask, setAsk] = useState('')
  const sel = menu?.sel

  useEffect(() => {
    // clicar no mesmo botão de novo fecha (toggle); detail null = começou um arrasto
    const onOpen = (e) => {
      setAsk('')
      setMenu((prev) => (prev ? null : e.detail))
    }
    window.addEventListener('nova:block-menu', onOpen)
    return () => window.removeEventListener('nova:block-menu', onOpen)
  }, [setMenu])

  // a alça fica à vista e clicável enquanto o menu está aberto; a seleção, pintada
  useEffect(() => {
    if (!menu) return
    if (menu.sel) {
      holdRange(editor, { from: menu.from, to: menu.to, cls: 'held' })
      return () => heldRange(editor)?.cls === 'held' && holdRange(editor, null)
    }
    const el = document.getElementById('nova-drag-handle')
    el?.classList.add('on')
    return () => el?.classList.remove('on')
  }, [menu, editor])

  const doc = editor.state.doc
  if (!menu || menu.to > doc.content.size || !(sel || doc.nodeAt(menu.from))) return null

  const close = () => setMenu(null)
  const transform = (item) => {
    const at = sel ? { from: menu.from, to: menu.to } : TextSelection.near(doc.resolve(menu.from + 1)).from
    item.apply(editor.chain().focus().setTextSelection(at))
    close()
  }
  const del = () => {
    editor.view.dispatch(sel ? editor.state.tr.delete(menu.from, menu.to) : editor.state.tr.deleteRange(menu.from, menu.to))
    editor.commands.focus()
    close()
  }
  const askAi = (request) => {
    close()
    onAskAi(menu, request)
  }
  const ai = onAskAi && aiTarget(doc, menu.from, menu.to, !sel)
  // nunca por cima do botão que abriu: o segundo clique no mesmo lugar fecha
  const place = (w, h) => {
    const beside = (gap) => (menu.left > w + gap + 8 ? menu.left - gap - w : menu.right + gap)
    if (!sel) return { left: beside(6), top: menu.top }
    const left = (menu.left + menu.right - w) / 2
    if (menu.bottom + 8 + h <= window.innerHeight - 8) return { left, top: menu.bottom + 8 }
    if (menu.top - 8 - h >= 8) return { left, top: menu.top - 8 - h }
    return { left: beside(8), top: menu.top }
  }

  return (
    <Menu key={menu.from} x={sel ? (menu.left + menu.right) / 2 : menu.right} y={sel ? menu.bottom : menu.top} place={place} className="block-menu with-ai" onClose={close}>
      {!sel && <FormatRow editor={editor} from={menu.from} to={menu.to} />}
      {ai && (
        <>
          <div className="block-menu-label">{t('block.ai')}</div>
          <form className="block-ask" onSubmit={(e) => { e.preventDefault(); if (ask.trim()) askAi(ask.trim()) }}>
            <Sparkles size={14} />
            <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={t('block.aiAsk')} aria-label={t('block.aiAsk')} />
          </form>
          {AI.map((it) => (
            <button key={it.labelKey} onClick={() => askAi(it.ask)}>
              <it.Icon size={14} /> {t(it.labelKey)}
            </button>
          ))}
          <div className="block-menu-sep" />
        </>
      )}
      <div className="block-menu-label">{t('block.transformInto')}</div>
      <div className="block-turn">
        {TRANSFORMS.map((it) => (
          <button key={it.labelKey} onClick={() => transform(it)}>
            <it.Icon size={14} /> {t(it.labelKey)}
          </button>
        ))}
      </div>
      <div className="block-menu-sep" />
      <button className="danger" onClick={del}>
        <Trash2 size={14} /> {t(sel ? 'block.deleteSelection' : 'block.deleteBlock')}
      </button>
    </Menu>
  )
}
