import { useEditor, EditorContent, ReactNodeViewRenderer, NodeViewWrapper, NodeViewContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import CodeBlock from '@tiptap/extension-code-block'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import Placeholder from '@tiptap/extension-placeholder'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Link from '@tiptap/extension-link'
import Underline from '@tiptap/extension-underline'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableHeader from '@tiptap/extension-table-header'
import TableCell from '@tiptap/extension-table-cell'
import { Markdown } from 'tiptap-markdown'
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { CellSelection } from '@tiptap/pm/tables'
import { Copy, Check, ChevronDown, Link2, Sparkles } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef } from 'react'
import { SlashCommands } from './slashCommands'
import { Dictation } from './Dictation'
import { Find } from './Find'
import { checkBurst } from '../lib/checkBurst'
import { ProgressTracker } from './ProgressTracker'
import { Collapsible } from './Collapsible'
import { SmartDropcursor } from './SmartDropcursor'
import { BlockDrag } from './BlockDrag'
import { FullDivider } from './FullDivider'
import TableControls from './TableControls'
import { NovaImage } from './NovaImage'
import { Reminder } from './Reminder'
import { PageMention } from './PageMention'
import { marquee } from '../lib/marquee'
import BlockHandleMenu, { FORMATS, toHref } from './BlockHandleMenu'
import { HeldRange } from './HeldRange'
import { AiSlot } from './AiSlot'
import { YouTube, VideoDialog, insertVideo } from './YouTube'
import { LinkPreview, PreviewDialog, insertPreview } from './LinkPreview'
import { useLang } from '../context/LanguageContext'

// segurar espaço para ditar só existe com teclado físico
const canHold = window.matchMedia('(pointer: fine)').matches

// Garante sempre um parágrafo vazio no fim do documento, pra dar pra clicar
// abaixo de blocos (tabela, código, toggle…) e digitar uma nova linha.
const TrailingNode = Extension.create({
  name: 'trailingNode',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('trailingNode'),
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((t) => t.docChanged)) return
          const { doc, tr, schema } = newState
          const last = doc.lastChild
          const needs = !last || last.type.name !== 'paragraph' || last.content.size > 0
          if (needs) return tr.insert(doc.content.size, schema.nodes.paragraph.create())
        },
      }),
    ]
  },
})

// Apagar uma "área" (seleção que cruza vários blocos, tabelas, toggles…)
// com Backspace/Delete — estilo Notion. Roda na frente do keymap da tabela.
const AreaDelete = Extension.create({
  name: 'areaDelete',
  priority: 1000,
  addKeyboardShortcuts() {
    const del = ({ editor }) => {
      const sel = editor.state.selection
      if (sel.empty) return false
      // dentro da tabela (seleção de células): deixa o padrão limpar o conteúdo
      if (sel instanceof CellSelection) return false
      // mesma linha de texto: deleção normal de texto
      if (sel.$from.sameParent(sel.$to)) return false
      // seleção cruza blocos -> apaga tudo de uma vez
      return editor.chain().deleteSelection().scrollIntoView().run()
    }
    return { Backspace: del, Delete: del }
  },
})

// Destaque estilo Notion: quando a seleção cobre 2+ blocos, marca cada bloco
// inteiro (não só o texto). O handle do drag move todos juntos.
const BlockSelectionHighlight = Extension.create({
  name: 'blockSelectionHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('blockSelectionHighlight'),
        props: {
          decorations(state) {
            const sel = state.selection
            if (sel.empty || sel instanceof CellSelection) return null
            const { from, to, doc } = { from: sel.from, to: sel.to, doc: state.doc }
            const decos = []
            doc.forEach((node, offset) => {
              const nFrom = offset
              const nTo = offset + node.nodeSize
              if (nFrom < to && nTo > from) decos.push(Decoration.node(nFrom, nTo, { class: 'block-selected' }))
            })
            if (decos.length < 2) return null // 1 bloco -> seleção de texto normal
            return DecorationSet.create(doc, decos)
          },
        },
      }),
    ]
  },
})

// Code block com botão de copiar (mantém o nome 'codeBlock' p/ serialização md)
function CodeBlockView({ node }) {
  const { t } = useLang()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    try {
      navigator.clipboard.writeText(node.textContent || '').then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1400)
      })
    } catch {}
  }
  return (
    <NodeViewWrapper className="codeblock">
      <button
        type="button"
        className="code-copy"
        contentEditable={false}
        onClick={copy}
        title={copied ? t('editor.copied') : t('editor.copy')}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
      <pre>
        <NodeViewContent as="code" />
      </pre>
    </NodeViewWrapper>
  )
}
const CodeBlockCopy = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
})

// TaskItem com node view própria: o checkbox atualiza o nó via getPos (sempre
// atual) em qualquer modo — inclusive leitura — sem depender de identidade.
const CheckTaskItem = TaskItem.extend({
  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      const li = document.createElement('li')
      const label = document.createElement('label')
      const styler = document.createElement('span')
      const checkbox = document.createElement('input')
      const content = document.createElement('div')
      label.contentEditable = 'false'
      checkbox.type = 'checkbox'
      checkbox.checked = node.attrs.checked
      checkbox.addEventListener('mousedown', (e) => e.preventDefault())
      const setChecked = (checked) => {
        if (typeof getPos !== 'function') return
        const pos = getPos()
        if (typeof pos !== 'number') return
        const { state, view } = editor
        const cur = state.doc.nodeAt(pos)
        if (!cur) return
        view.dispatch(state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, checked }))
        if (checked) checkBurst(checkbox)
      }
      checkbox.addEventListener('change', (event) => setChecked(event.target.checked))
      // no modo leitura, clicar no TEXTO do item também marca/desmarca
      content.addEventListener('click', () => {
        if (editor.isEditable) return
        const cur = typeof getPos === 'function' ? editor.state.doc.nodeAt(getPos()) : null
        setChecked(!(cur && cur.attrs.checked))
      })
      Object.entries(this.options.HTMLAttributes).forEach(([k, v]) => li.setAttribute(k, v))
      li.dataset.checked = node.attrs.checked
      label.append(checkbox, styler)
      li.append(label, content)
      Object.entries(HTMLAttributes).forEach(([k, v]) => li.setAttribute(k, v))
      return {
        dom: li,
        contentDOM: content,
        update: (updated) => {
          if (updated.type !== this.type) return false
          li.dataset.checked = updated.attrs.checked
          checkbox.checked = updated.attrs.checked
          return true
        },
      }
    }
  },
})

// O handle de arrastar é posicionado com coordenadas de viewport (position:fixed).
// Se ele for filho do editor e algum ancestral tiver transform, o fixed passa a
// ser relativo a esse ancestral (vai pro lugar errado / some). Por isso criamos
// o elemento no <body> e passamos via dragHandleSelector.
function ensureDragHandle() {
  let el = document.getElementById('nova-drag-handle')
  if (!el) {
    el = document.createElement('div')
    el.id = 'nova-drag-handle'
    el.className = 'drag-handle hide'
    document.body.appendChild(el)
  }
  return el
}

// Barra ao selecionar texto: negrito, itálico, sublinhar, link e o painel com o resto
// (held: ele está aberto, então a barra fica onde está).
function BubbleToolbar({ editor, held }) {
  const { t } = useLang()
  const [box, setBox] = useState(null)
  const [linkMode, setLinkMode] = useState(false)
  const [linkVal, setLinkVal] = useState('')
  const inputRef = useRef(null)
  const barRef = useRef(null)
  const hold = useRef(held)
  hold.current = held
  const selecting = useRef(false) // mouse pressionado arrastando a seleção

  useEffect(() => {
    if (!editor) return
    let raf = 0
    const compute = () => {
      if (hold.current) return
      const { state, view } = editor
      const sel = state.selection
      const isText = sel instanceof TextSelection && !sel.empty
      // enquanto arrasta o mouse, não mostra — só quando soltar
      if (selecting.current || !isText || !editor.isEditable || !view.hasFocus() || editor.isActive('codeBlock')) {
        if (!linkMode) setBox(null)
        return
      }
      try {
        const a = view.coordsAtPos(sel.from)
        const b = view.coordsAtPos(sel.to)
        setBox({ left: (a.left + b.left) / 2, top: Math.min(a.top, b.top) })
      } catch {
        setBox(null)
      }
    }
    const onSel = () => {
      setLinkMode(false)
      compute()
    }
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(compute)
    }
    const onBlur = () =>
      setTimeout(() => {
        if (linkMode || hold.current) return
        if (barRef.current && barRef.current.contains(document.activeElement)) return
        if (editor.view.hasFocus()) return
        setBox(null)
      }, 120)
    // esconde durante o arrasto; recalcula ao soltar o mouse
    const onDown = () => {
      selecting.current = true
      if (!linkMode) setBox(null)
    }
    const onUp = () => {
      if (!selecting.current) return
      selecting.current = false
      setTimeout(compute, 0)
    }
    editor.on('selectionUpdate', onSel)
    editor.on('transaction', compute)
    editor.on('blur', onBlur)
    editor.view.dom.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('scroll', onScroll, true)
    compute()
    return () => {
      editor.off('selectionUpdate', onSel)
      editor.off('transaction', compute)
      editor.off('blur', onBlur)
      editor.view.dom.removeEventListener('mousedown', onDown)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('scroll', onScroll, true)
      cancelAnimationFrame(raf)
    }
  }, [editor, linkMode])

  useEffect(() => {
    if (linkMode) {
      setLinkVal(editor.getAttributes('link')?.href || '')
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [linkMode, editor])

  // centrada na seleção, sem sair da tela
  useLayoutEffect(() => {
    const bar = barRef.current
    if (!bar || !box) return
    const half = bar.offsetWidth / 2 + 8
    bar.style.left = Math.max(half, Math.min(box.left, window.innerWidth - half)) + 'px'
  })

  if (!box) return null

  const applyLink = () => {
    const href = linkVal.trim()
    const chain = editor.chain().focus().extendMarkRange('link')
    if (href) chain.setLink({ href: toHref(href) }).run()
    else chain.unsetLink().run()
    setLinkMode(false)
  }

  const toggleMore = () => {
    const { from, to } = editor.state.selection
    const r = barRef.current.getBoundingClientRect()
    const { bottom } = editor.view.coordsAtPos(to, -1)
    window.dispatchEvent(new CustomEvent('nova:block-menu', { detail: { sel: true, from, to, left: r.left, right: r.right, top: r.top, bottom: Math.max(bottom, r.bottom) } }))
  }

  const btn = (active, onClick, children, title, extra = '') => (
    <button
      type="button"
      className={'bubble-btn ' + extra + (active ? ' on' : '')}
      title={title}
      onMouseDown={(e) => {
        e.preventDefault()
        onClick()
      }}
    >
      {children}
    </button>
  )

  return createPortal(
    <div ref={barRef} className="bubble-bar" style={{ top: box.top }}>
      {linkMode ? (
        <input
          ref={inputRef}
          className="bubble-link"
          placeholder={t('editor.pasteLink')}
          value={linkVal}
          onChange={(e) => setLinkVal(e.target.value)}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              applyLink()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setLinkMode(false)
            }
          }}
        />
      ) : (
        <>
          {FORMATS.map(({ mark, labelKey, Icon, run }) => (
            <Fragment key={mark}>{btn(editor.isActive(mark), () => run(editor.chain().focus()).run(), <Icon size={16} />, t(labelKey))}</Fragment>
          ))}
          {btn(editor.isActive('link'), () => { if (held) toggleMore(); setLinkMode(true) }, <Link2 size={16} />, t('editor.link'))}
          <span className="bubble-sep" />
          {btn(held, toggleMore, <><Sparkles size={15} /> {t('editor.edit')} <ChevronDown size={13} /></>, t('editor.editTitle'), 'wide')}
        </>
      )}
    </div>,
    document.body,
  )
}

// Editor de texto rico com armazenamento em Markdown.
// onChange recebe o conteúdo já convertido para markdown.
// onEditor entrega a instância (para foco a partir do título, etc).
export default function Editor({ content, onChange, onEditor, onAskAi, editable = true }) {
  const { t } = useLang()
  const edRef = useRef(null)
  const [menu, setMenu] = useState(null) // painel de edição aberto (alça ou seleção)
  const [video, setVideo] = useState(false) // "/vídeo": pedindo o link
  const [preview, setPreview] = useState(false) // "/link": pedindo o endereço
  const editor = useEditor({
    editable,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
        dropcursor: false,
      }),
      SmartDropcursor,
      CodeBlockCopy,
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ node }) =>
          node.type.name === 'paragraph'
            ? t(canHold ? 'editor.placeholderHold' : 'editor.placeholder')
            : '',
      }),
      TaskList,
      CheckTaskItem.configure({ nested: true }),
      PageMention,
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener' } }),
      Underline,
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      NovaImage.configure({ inline: false }),
      Reminder,
      YouTube,
      LinkPreview,
      ProgressTracker,
      Collapsible,
      TrailingNode,
      AreaDelete,
      BlockSelectionHighlight,
      HeldRange,
      AiSlot,
      FullDivider,
      BlockDrag.configure({ handle: ensureDragHandle }),
      SlashCommands,
      Dictation,
      Find,
      Markdown.configure({ html: true, linkify: true, transformPastedText: true, transformCopiedText: true }),
    ],
    content: content || '',
    onUpdate: ({ editor }) => onChange(editor.storage.markdown.getMarkdown()),
  })

  useEffect(() => {
    if (editor) {
      edRef.current = editor
      onEditor?.(editor)
    }
  }, [editor, onEditor])

  useEffect(() => {
    const on = () => setVideo(true)
    const onPreview = () => setPreview(true)
    window.addEventListener('nova:add-video', on)
    window.addEventListener('nova:add-preview', onPreview)
    return () => {
      window.removeEventListener('nova:add-video', on)
      window.removeEventListener('nova:add-preview', onPreview)
    }
  }, [])

  // alterna modo leitura (sem teclado) mantendo checkbox clicável
  useEffect(() => {
    if (editor) editor.setEditable(editable, false) // só trava/destrava: não é edição
  }, [editor, editable])

  // recarrega conteúdo ao trocar de documento
  useEffect(() => {
    if (!editor) return
    const current = editor.storage.markdown.getMarkdown()
    if ((content || '') !== current) editor.commands.setContent(content || '', false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, editor])

  // caixa de seleção ao arrastar a partir de um espaço vazio da página (só com mouse)
  useEffect(() => {
    if (!editor || !window.matchMedia('(pointer: fine)').matches) return
    const page = editor.view.dom.closest('.editor-page') || document.body
    return marquee(editor, page)
  }, [editor])

  // esconde o handle de forma robusta (ele ficava "preso" sobre outras notas).
  useEffect(() => {
    if (!editor) return
    const el = document.getElementById('nova-drag-handle')
    if (!el) return
    const onDocMove = (ev) => {
      if (ev.buttons || el.classList.contains('hide') || el.classList.contains('on')) return
      const ed = editor.view.dom.getBoundingClientRect()
      const h = el.getBoundingClientRect()
      const inEd = ev.clientX >= ed.left - 44 && ev.clientX <= ed.right + 12 && ev.clientY >= ed.top && ev.clientY <= ed.bottom
      const inH = ev.clientX >= h.left - 6 && ev.clientX <= h.right + 6 && ev.clientY >= h.top - 6 && ev.clientY <= h.bottom + 6
      if (!inEd && !inH) el.classList.add('hide')
    }
    document.addEventListener('mousemove', onDocMove)
    return () => {
      document.removeEventListener('mousemove', onDocMove)
      el.classList.add('hide') // ao trocar de nota/desmontar, some o handle
    }
  }, [editor])

  return (
    <>
      <EditorContent editor={editor} />
      {editor && <BubbleToolbar editor={editor} held={!!menu?.sel} />}
      {editor && <BlockHandleMenu editor={editor} menu={menu} setMenu={setMenu} onAskAi={onAskAi} />}
      {editor && editable && <TableControls editor={editor} />}
      {video && <VideoDialog onCancel={() => { setVideo(false); editor?.commands.focus() }} onDone={async (url) => { const ok = await insertVideo(editor, url); if (ok) setVideo(false); return ok }} />}
      {preview && <PreviewDialog onCancel={() => { setPreview(false); editor?.commands.focus() }} onDone={async (url) => { const ok = await insertPreview(editor, url); if (ok) setPreview(false); return ok }} />}
    </>
  )
}
