import { useEffect, useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'
import { Globe } from 'lucide-react'
import Modal from './Modal'
import { useLang } from '../context/LanguageContext'
import { toast } from '../lib/toast'
import { translate } from '../lib/i18n'
import { cachedPreview, hostOf, previewInfo, previewMarkdown, previewTitle, previewUrl } from '../lib/linkPreview'

// Cartão de link na nota: título, descrição, site e a imagem da página; clicar abre em outra aba.
// Título e descrição moram na nota; a imagem e o ícone vêm da página (ficam guardados no aparelho).
function LinkCard({ node, selected }) {
  const { t } = useLang()
  const { url, title, desc } = node.attrs
  const host = hostOf(url)
  const [extra, setExtra] = useState(() => cachedPreview(url))
  const [noImage, setNoImage] = useState(false)
  const [noIcon, setNoIcon] = useState(false)
  useEffect(() => {
    let alive = true
    setExtra(cachedPreview(url))
    setNoImage(false)
    setNoIcon(false)
    previewInfo(url).then((info) => alive && info && setExtra(info))
    return () => { alive = false }
  }, [url])
  const open = () => window.open(url, '_blank', 'noopener')
  const image = !noImage && extra?.image
  return (
    <NodeViewWrapper className={'link-card' + (selected ? ' selected' : '')} data-drag-handle="">
      <button type="button" className="link-open" contentEditable={false} onClick={open} aria-label={t('preview.open', { title: title || host })} title={t('preview.openHint')}>
        <span className="link-meta">
          <span className="link-title">{title || host}</span>
          {desc && <span className="link-desc">{desc}</span>}
          <span className="link-host">
            {extra?.icon && !noIcon ? <img src={extra.icon} alt="" loading="lazy" draggable={false} onError={() => setNoIcon(true)} /> : <Globe size={13} />}
            <span>{host}</span>
          </span>
        </span>
        {image && <span className="link-thumb"><img src={image} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={() => setNoImage(true)} /></span>}
      </button>
    </NodeViewWrapper>
  )
}

const lang = () => { try { return localStorage.getItem('nova-lang') || 'pt' } catch { return 'pt' } }

// insere o cartão (só se a página respondeu); devolve true se entrou
export async function insertPreview(editor, raw, at, quiet) {
  const say = (key) => { if (!quiet) toast(translate(lang(), key)) }
  const url = previewUrl(raw)
  if (!url) { say('preview.badLink'); return false }
  const info = await previewInfo(url)
  if (!info) { say(info === null ? 'preview.notFound' : 'preview.offline'); return false }
  if (editor.isDestroyed) return false
  const node = { type: 'linkPreview', attrs: { url, title: info.title, desc: info.description } }
  const chain = editor.chain().focus()
  ;(at == null ? chain.insertContent(node) : chain.insertContentAt(at, node)).run()
  return true
}

export const LinkPreview = Node.create({
  name: 'linkPreview',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      url: { default: null, parseHTML: (el) => el.getAttribute('data-url'), renderHTML: (a) => ({ 'data-url': a.url }) },
      title: { default: '', parseHTML: (el) => el.getAttribute('data-title') || '', renderHTML: (a) => ({ 'data-title': a.title }) },
      desc: { default: '', parseHTML: (el) => el.getAttribute('data-desc') || '', renderHTML: (a) => ({ 'data-desc': a.desc }) },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="link-preview"]', getAttrs: (el) => (previewUrl(el.getAttribute('data-url')) ? null : false) }]
  },

  // HTML (copiar/colar entre notas): o cartão + um link de verdade para quem não o conhece
  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'link-preview' }), ['a', { href: node.attrs.url }, '🔗 ' + (node.attrs.title || hostOf(node.attrs.url))]]
  },

  addNodeView() {
    return ReactNodeViewRenderer(LinkCard)
  },

  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          state.write(previewMarkdown({ url: node.attrs.url, title: node.attrs.title, description: node.attrs.desc }))
          state.closeBlock(node)
        },
        parse: {
          // um parágrafo que é só "[🔗 …](link)" volta a ser o cartão
          updateDOM(el) {
            el.querySelectorAll('p').forEach((p) => {
              const a = p.firstElementChild
              if (p.childElementCount !== 1 || a.tagName !== 'A' || p.textContent.trim() !== a.textContent.trim()) return
              const url = previewUrl(a.getAttribute('href'))
              if (!url || !a.textContent.trim().startsWith('🔗')) return
              const div = document.createElement('div')
              div.setAttribute('data-type', 'link-preview')
              div.setAttribute('data-url', url)
              div.setAttribute('data-title', previewTitle(a.textContent, url))
              div.setAttribute('data-desc', a.getAttribute('title') || '')
              p.replaceWith(div)
            })
          },
        },
      },
    }
  },

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        props: {
          // colar só um link numa linha vazia vira o cartão; se a página não responder, fica o link
          handlePaste(view, event) {
            const text = event.clipboardData?.getData('text/plain')?.trim()
            if (!text || /\s/.test(text) || event.clipboardData.getData('text/html').includes('data-type="link-preview"')) return false
            if (!/^https?:\/\//i.test(text) || !previewUrl(text)) return false
            const { $from, empty } = view.state.selection
            if (!empty || !$from.parent.isTextblock || $from.parent.content.size || $from.depth !== 1) return false
            event.preventDefault()
            // o link entra na hora; o cartão toma o lugar dele quando a página responde
            const link = { type: 'text', text, marks: [{ type: 'link', attrs: { href: text } }] }
            editor.chain().focus().insertContent(link).run()
            previewInfo(text).then((info) => {
              if (!info || editor.isDestroyed) return
              let done = false
              editor.state.doc.descendants((n, pos) => {
                if (done || n.type.name !== 'paragraph') return !done
                // só troca se a linha ainda é exatamente o link colado
                if (n.textContent === text && n.childCount === 1) {
                  editor.chain().insertContentAt({ from: pos, to: pos + n.nodeSize }, { type: 'linkPreview', attrs: { url: previewUrl(text), title: info.title, desc: info.description } }).run()
                  done = true
                }
                return false
              })
            })
            return true
          },
        },
      }),
    ]
  },
})

// "/link": pede o endereço
export function PreviewDialog({ onDone, onCancel }) {
  const { t } = useLang()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useRef(null)
  useEffect(() => { field.current?.focus() }, [])
  // aceita o endereço sem "https://"
  const full = /^https?:\/\//i.test(url.trim()) ? url.trim() : url.trim() ? 'https://' + url.trim() : ''
  const ok = !!previewUrl(full)
  const submit = async () => {
    if (!ok || busy) return
    setBusy(true)
    const done = await onDone(full)
    if (!done) setBusy(false)
  }
  return (
    <Modal label={t('preview.title')} onClose={onCancel} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}>
      <div className="modal-title">{t('preview.title')}</div>
      <label className="modal-label" htmlFor="preview-url">{t('preview.link')}</label>
      <input id="preview-url" ref={field} className="field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" />
      {url.trim() && !ok && <p className="hint video-bad">{t('preview.badLink')}</p>}
      <div className="modal-actions">
        <button className="btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
        <button className="btn-primary" disabled={!ok || busy} onClick={submit}>{busy ? t('preview.checking') : t('common.insert')}</button>
      </div>
    </Modal>
  )
}
