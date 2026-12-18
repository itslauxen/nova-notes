import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { findKey } from './Find'

// Lupa que vira o campo de busca (do Nova Lab) e, aberta, acompanha a rolagem
// no alto da nota com o contador e as setas de ocorrência.
export default function FindInNote({ editor }) {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [{ index, hits }, setFound] = useState({ index: 0, hits: [] })
  const input = useRef(null), btn = useRef(null), root = useRef(null)

  useEffect(() => {
    if (!editor) return
    const sync = () => setFound(findKey.getState(editor.state))
    editor.on('transaction', sync)
    return () => editor.off('transaction', sync)
  }, [editor])

  const go = (meta) => {
    editor.view.dispatch(editor.state.tr.setMeta(findKey, meta).setMeta('addToHistory', false))
    if (!findKey.getState(editor.state).hits.length) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() =>
      editor.view.dom.querySelector('.find-hit.now, .find-title.now .toggle-head')?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }))
  }
  const type = (v) => { setValue(v); go({ query: v, index: 0 }) }
  const step = (d) => hits.length && go({ index: (index + d + hits.length) % hits.length })
  const show = () => {
    setOpen(true)
    input.current.focus({ preventScroll: true }) // no mesmo toque: é o que abre o teclado no iPhone
  }
  const hide = () => {
    type('')
    setOpen(false)
    btn.current.focus({ preventScroll: true })
  }
  const off = open ? 0 : -1
  const none = !hits.length

  return (
    <div className={'find' + (open ? ' open' : '')}>
      <div
        ref={root}
        role="search"
        className="find-box"
        onBlur={(e) => { if (!value && !root.current.contains(e.relatedTarget)) setOpen(false) }}
        onKeyDown={(e) => {
          if (!open) return
          if (e.key === 'Escape') { e.preventDefault(); hide() }
          else if (e.key === 'Enter' && e.target === input.current) { e.preventDefault(); step(e.shiftKey ? -1 : 1) }
        }}
      >
        <button ref={btn} type="button" className="find-icon" onClick={show} title={t('find.open')} aria-label={t('find.open')} aria-expanded={open}>
          <Search size={17} />
        </button>
        <input ref={input} value={value} onChange={(e) => type(e.target.value)} placeholder={t('find.open')} aria-label={t('find.open')} tabIndex={off} />
        <span className={'find-count' + (value && none ? ' none' : '')} role="status">{value && `${none ? 0 : index + 1}/${hits.length}`}</span>
        <button type="button" className="find-btn" onClick={() => step(-1)} disabled={none} title={t('find.prev')} aria-label={t('find.prev')} tabIndex={off}><ChevronUp size={16} /></button>
        <button type="button" className="find-btn" onClick={() => step(1)} disabled={none} title={t('find.next')} aria-label={t('find.next')} tabIndex={off}><ChevronDown size={16} /></button>
        <button type="button" className="find-btn" onClick={hide} title={t('common.close')} aria-label={t('common.close')} tabIndex={off}><X size={15} /></button>
      </div>
    </div>
  )
}
