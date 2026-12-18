import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useExit } from '../lib/useExit'
import { refocus } from '../lib/refocus'

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)'

// Base de todos os diálogos: fundo, entrada/saída animadas, Esc, foco preso
// dentro do popup e devolvido a quem abriu.
export default function Modal({ onClose, onKeyDown, label, children }) {
  const backdrop = useRef(null)
  const panel = useRef(null)
  const pressedOutside = useRef(false)
  const opener = useRef(document.activeElement)
  const close = useRef(onClose)
  close.current = onClose
  useExit(backdrop)

  useEffect(() => {
    const from = opener.current
    if (!panel.current.contains(document.activeElement)) panel.current.focus({ preventScroll: true })
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close.current()
      } else if (e.key === 'Tab') {
        const items = [...panel.current.querySelectorAll(FOCUSABLE)]
        if (!items.length) return
        const first = items[0], last = items[items.length - 1]
        const at = document.activeElement
        if (!panel.current.contains(at)) { e.preventDefault(); first.focus() }
        else if (e.shiftKey && (at === first || at === panel.current)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const at = document.activeElement
      if (from?.isConnected && (!at || at === document.body)) refocus(from)
    }
  }, [])

  return createPortal(
    <div
      ref={backdrop}
      className="modal-backdrop"
      // só fecha se o clique COMEÇOU fora: selecionar um texto e soltar o mouse
      // fora do popup não pode fechar e perder o que foi digitado
      onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget }}
      onClick={(e) => { if (e.target === e.currentTarget && pressedOutside.current) onClose() }}
    >
      <div ref={panel} className="modal" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}>
        {children}
      </div>
    </div>,
    document.body,
  )
}
