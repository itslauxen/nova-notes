import { useEffect, useRef, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'
import { Play } from 'lucide-react'
import Modal from './Modal'
import { useLang } from '../context/LanguageContext'
import { toast } from '../lib/toast'
import { translate } from '../lib/i18n'
import { splitLabel, thumbUrl, videoId, videoInfo, videoMarkdown, watchUrl } from '../lib/youtube'

// Cartão de vídeo do YouTube na nota: capa, título e canal; clicar abre o YouTube em outra aba.
function VideoCard({ node, selected }) {
  const { t } = useLang()
  const { vid, title, author } = node.attrs
  const [broken, setBroken] = useState(false)
  const open = () => window.open(watchUrl(vid), '_blank', 'noopener')
  return (
    <NodeViewWrapper className={'yt-card' + (selected ? ' selected' : '')} data-drag-handle="">
      <button
        type="button"
        className="yt-open"
        contentEditable={false}
        onClick={open}
        aria-label={t('video.open', { title: title || 'YouTube' })}
        title={t('video.openHint')}
      >
        <span className="yt-thumb">
          {!broken && <img src={thumbUrl(vid)} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />}
          <span className="yt-play"><Play size={18} fill="currentColor" /></span>
        </span>
        <span className="yt-meta">
          <span className="yt-title">{title || 'YouTube'}</span>
          {author && <span className="yt-author">{author}</span>}
          <span className="yt-host">youtube.com</span>
        </span>
      </button>
    </NodeViewWrapper>
  )
}

const lang = () => { try { return localStorage.getItem('nova-lang') || 'pt' } catch { return 'pt' } }

// insere o cartão (só se o vídeo existe); devolve true se entrou
export async function insertVideo(editor, url, at) {
  const id = videoId(url)
  if (!id) { toast(translate(lang(), 'video.notYoutube')); return false }
  const info = await videoInfo(id)
  if (!info) { toast(translate(lang(), info === null ? 'video.notFound' : 'video.offline')); return false }
  if (editor.isDestroyed) return false
  const node = { type: 'youtube', attrs: { vid: id, title: info.title, author: info.author } }
  const chain = editor.chain().focus()
  ;(at == null ? chain.insertContent(node) : chain.insertContentAt(at, node)).run()
  return true
}

export const YouTube = Node.create({
  name: 'youtube',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      vid: { default: null, parseHTML: (el) => el.getAttribute('data-vid'), renderHTML: (a) => ({ 'data-vid': a.vid }) },
      title: { default: '', parseHTML: (el) => el.getAttribute('data-title') || '', renderHTML: (a) => ({ 'data-title': a.title }) },
      author: { default: '', parseHTML: (el) => el.getAttribute('data-author') || '', renderHTML: (a) => ({ 'data-author': a.author }) },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="youtube"]', getAttrs: (el) => (videoId(watchUrl(el.getAttribute('data-vid'))) ? null : false) }]
  },

  // HTML (copiar/colar entre notas): o cartão + um link de verdade para quem não o conhece
  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'youtube' }), ['a', { href: watchUrl(node.attrs.vid) }, '▶ ' + (node.attrs.title || 'YouTube')]]
  },

  addNodeView() {
    return ReactNodeViewRenderer(VideoCard)
  },

  addStorage() {
    return {
      markdown: {
        serialize(state, node) {
          state.write(videoMarkdown({ id: node.attrs.vid, title: node.attrs.title, author: node.attrs.author }))
          state.closeBlock(node)
        },
        parse: {
          // um parágrafo que é só "[▶ …](link do YouTube)" volta a ser o cartão
          updateDOM(el) {
            el.querySelectorAll('p').forEach((p) => {
              const a = p.firstElementChild
              if (p.childElementCount !== 1 || a.tagName !== 'A' || p.textContent.trim() !== a.textContent.trim()) return
              const id = videoId(a.getAttribute('href'))
              if (!id || !a.textContent.trim().startsWith('▶')) return
              const { title, author } = splitLabel(a.textContent)
              const div = document.createElement('div')
              div.setAttribute('data-type', 'youtube')
              div.setAttribute('data-vid', id)
              div.setAttribute('data-title', title)
              div.setAttribute('data-author', author)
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
          // colar só um link do YouTube numa linha vazia vira o cartão
          handlePaste(view, event) {
            const text = event.clipboardData?.getData('text/plain')?.trim()
            if (!text || /\s/.test(text) || event.clipboardData.getData('text/html').includes('data-type="youtube"')) return false
            if (!videoId(text)) return false
            const { $from, empty } = view.state.selection
            if (!empty || !$from.parent.isTextblock || $from.parent.content.size) return false
            event.preventDefault()
            const at = $from.before()
            const size = $from.parent.nodeSize
            insertVideo(editor, text, { from: at, to: at + size }).then((ok) => {
              if (!ok && !editor.isDestroyed) editor.chain().focus().insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href: text } }] }).run()
            })
            return true
          },
        },
      }),
    ]
  },
})

// "/vídeo": pede o link
export function VideoDialog({ onDone, onCancel }) {
  const { t } = useLang()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useRef(null)
  useEffect(() => { field.current?.focus() }, [])
  const ok = !!videoId(url)
  const submit = async () => {
    if (!ok || busy) return
    setBusy(true)
    const done = await onDone(url.trim())
    if (!done) setBusy(false)
  }
  return (
    <Modal label={t('video.title')} onClose={onCancel} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}>
      <div className="modal-title">{t('video.title')}</div>
      <label className="modal-label" htmlFor="video-url">{t('video.link')}</label>
      <input id="video-url" ref={field} className="field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" inputMode="url" />
      {url.trim() && !ok && <p className="hint video-bad">{t('video.notYoutube')}</p>}
      <div className="modal-actions">
        <button className="btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
        <button className="btn-primary" disabled={!ok || busy} onClick={submit}>{busy ? t('video.checking') : t('common.insert')}</button>
      </div>
    </Modal>
  )
}
