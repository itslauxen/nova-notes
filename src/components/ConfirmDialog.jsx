import { useEffect } from 'react'
import { useLang } from '../context/LanguageContext'
import Modal from './Modal'

// Modal de confirmação. Enter confirma, Esc cancela.
export default function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }) {
  const { t } = useLang()
  const titleText = title ?? t('common.confirm')
  const confirmText = confirmLabel ?? t('common.delete')
  useEffect(() => {
    const onKey = (e) => {
      // com um botão focado, o Enter já é o clique dele (no Cancelar, cancela)
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); onConfirm() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onConfirm])

  return (
    <Modal onClose={onCancel} label={titleText}>
      <div className="modal-title">{titleText}</div>
      {message && <div className="modal-msg">{message}</div>}
      <div className="modal-actions">
        <button className="btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
        <button className="btn-danger" onClick={onConfirm} autoFocus>{confirmText}</button>
      </div>
    </Modal>
  )
}
