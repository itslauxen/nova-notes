import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { useExit } from '../lib/useExit'
import { useMorph } from '../lib/useMorph'
import { refocus } from '../lib/refocus'

const GAP = 8 // distância mínima das bordas da tela

// X exatamente em cima do botão que abriu: um segundo clique, sem mexer o mouse, fecha.
// Fica fora do painel para não andar junto com ele durante o morph.
function CloseX({ from, onClose }) {
  const { t } = useLang()
  const ref = useRef(null)
  useExit(ref)
  useLayoutEffect(() => {
    // pelo centro: o botão ainda pode estar encolhido pelo clique
    const b = from.current, r = b.getBoundingClientRect()
    Object.assign(ref.current.style, {
      left: r.left + r.width / 2 - b.offsetWidth / 2 + 'px',
      top: r.top + r.height / 2 - b.offsetHeight / 2 + 'px',
      width: b.offsetWidth + 'px',
      height: b.offsetHeight + 'px',
    })
  }, [from])
  return (
    <button ref={ref} type="button" className="menu-x" onClick={onClose} title={t('common.close')} aria-label={t('common.close')}>
      <X size={17} />
    </button>
  )
}

// Menu flutuante: abre a partir de (x, y), cresce do ponto de origem e nunca
// sai da tela. morphFrom: ref do botão que se transforma no menu. closeX: põe um X no lugar desse botão. align="right" alinha a borda direita em x; up abre para cima.
// place(largura, altura): escolhe o canto superior esquerdo; (x, y) fica sendo só a origem do movimento.
export default function Menu({ x, y, align = 'left', up = false, place, className = '', morphFrom, closeX = false, onClose, children }) {
  const ref = useRef(null)
  const [, redraw] = useState(0)
  const opener = useRef(document.activeElement)
  const close = useRef(onClose)
  close.current = onClose
  // sem dependências: reposiciona se o conteúdo mudar de tamanho
  useLayoutEffect(() => {
    const el = ref.current
    const w = el.offsetWidth, h = el.offsetHeight
    const want = place?.(w, h)
    const wantLeft = want ? want.left : align === 'right' ? x - w : x
    const wantTop = want ? want.top : up ? y - h : y
    const left = Math.max(GAP, Math.min(wantLeft, window.innerWidth - w - GAP))
    const top = Math.max(GAP, Math.min(wantTop, window.innerHeight - h - GAP))
    el.style.left = left + 'px'
    el.style.top = top + 'px'
    el.style.transformOrigin = `${Math.max(0, Math.min(w, x - left))}px ${Math.max(0, Math.min(h, y - top))}px`
  })

  // depois do posicionamento acima: ele mede o menu já no lugar
  useMorph(ref, { source: morphFrom && (() => morphFrom.current), up })

  useEffect(() => {
    const from = opener.current
    ref.current.focus({ preventScroll: true })
    const typing = () => document.activeElement?.matches('textarea, input:not([type="checkbox"])') && ref.current?.contains(document.activeElement)
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return }
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || typing()) return
      e.preventDefault()
      const items = [...ref.current.querySelectorAll('button:not(:disabled)')]
      const i = items.indexOf(document.activeElement)
      const next = e.key === 'ArrowDown' ? i + 1 : i < 0 ? items.length - 1 : i - 1
      items[(next + items.length) % items.length]?.focus()
    }
    // o teclado do celular também muda a tela, mas só na altura: aí o menu se reajusta
    const width = window.innerWidth
    const touch = window.matchMedia('(pointer: coarse)').matches
    const onResize = () => { if (typing() || (touch && window.innerWidth === width)) redraw((n) => n + 1); else close.current() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      const at = document.activeElement
      if (from?.isConnected && (!at || at === document.body)) refocus(from)
    }
  }, [])

  return createPortal(
    <>
      <div className="menu-backdrop" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose() }} />
      <div ref={ref} className={'card-menu floating ' + (closeX ? 'has-x ' : '') + className} tabIndex={-1}>{children}</div>
      {closeX && <CloseX from={morphFrom} onClose={onClose} />}
    </>,
    document.body,
  )
}
