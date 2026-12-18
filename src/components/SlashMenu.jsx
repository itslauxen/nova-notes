import { Fragment, forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { CornerDownLeft } from 'lucide-react'
import { useLang } from '../context/LanguageContext'

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Menu que aparece ao digitar "/" — navegável por teclado e mouse.
// Sem busca, os itens vêm separados por seção.
const SlashMenu = forwardRef(function SlashMenu({ items, command, query }, ref) {
  const { t } = useLang()
  const [sel, setSel] = useState(0)
  const root = useRef(null)
  const list = useRef(null)
  const mark = useRef(null)
  const last = useRef({ items: null, height: 0, anim: null })
  const grouped = !query

  useLayoutEffect(() => setSel(0), [items])

  // filtrando, a altura acompanha a lista em vez de pular
  useLayoutEffect(() => {
    const el = root.current, l = last.current
    const from = l.anim?.playState === 'running' ? el.offsetHeight : l.height
    l.anim?.cancel()
    const to = (l.height = el.offsetHeight)
    if (from && from !== to && !calm())
      l.anim = el.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration: 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
  }, [items])

  // o destaque é um só e desliza entre os itens; a lista acompanha
  useLayoutEffect(() => {
    const on = list.current.querySelector('.slash-item.active')
    const changed = last.current.items !== items
    last.current.items = items
    mark.current.style.opacity = on ? 1 : 0
    if (!on) return
    mark.current.style.transition = changed ? 'none' : ''
    const put = () => {
      mark.current.style.translate = `0 ${on.offsetTop}px`
      mark.current.style.height = on.offsetHeight + 'px'
    }
    put()
    // ao abrir, o menu é montado fora da página e mede zero: mede de novo quando entra nela
    const ro = new ResizeObserver(put)
    ro.observe(on)
    if (sel === 0) list.current.scrollTop = 0
    else on.scrollIntoView({ block: 'nearest' })
    return () => ro.disconnect()
  }, [sel, items])

  const pick = (i) => {
    const item = items[i]
    if (item) command(item)
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (!items.length) return false // nada encontrado: as teclas são do texto
      if (event.key === 'ArrowUp') {
        setSel((s) => (s + items.length - 1) % items.length)
        return true
      }
      if (event.key === 'ArrowDown') {
        setSel((s) => (s + 1) % items.length)
        return true
      }
      if (event.key === 'Enter') {
        pick(sel)
        return true
      }
      return false
    },
  }))

  const current = items[sel]
  return (
    <div className="slash-menu" ref={root}>
      <div className="slash-list" ref={list} role="listbox">
        <span className="slash-mark" ref={mark} aria-hidden="true" />
        {!items.length && <div className="slash-empty">{t('common.nothingFound')}</div>}
        {items.map((it, i) => (
          <Fragment key={it.title}>
            {grouped && it.group !== items[i - 1]?.group && <div className="slash-group">{t('slash.group.' + it.group)}</div>}
            <button
              type="button"
              role="option"
              aria-selected={i === sel}
              className={'slash-item' + (i === sel ? ' active' : '') + (it.group === 'ai' ? ' ai' : '')}
              style={{ '--i': Math.min(i, 9) }}
              // move, não enter: rolar com o mouse parado em cima não pode roubar a seleção
              onMouseMove={() => setSel(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(i) }}
            >
              <span className="slash-ico"><it.Icon size={16} strokeWidth={1.9} /></span>
              <span className="slash-t">{t(it.titleKey)}</span>
              {it.hint && <span className="slash-hint">{it.hint}</span>}
              {it.hintKey && <span className="slash-hint key">{t(it.hintKey)}</span>}
            </button>
          </Fragment>
        ))}
      </div>
      {current && (
        <div className="slash-foot">
          <span>{t(current.subtitleKey)}</span>
          <CornerDownLeft size={13} />
        </div>
      )}
    </div>
  )
})

export default SlashMenu
