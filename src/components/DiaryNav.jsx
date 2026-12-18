import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { dayKey } from '../lib/calendar'
import { diaryTitle, plain, shortDay } from '../lib/diary'

const SHOW = 7

// Diário na sidebar: os dias escritos, mais novos primeiro
export default function DiaryNav({ diary, onContextMenu }) {
  const { t, lang } = useLang()
  const { pathname, state } = useLocation()
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('nova-diary-closed') !== '1' } catch { return true } })
  const [all, setAll] = useState(false)
  const toggle = () => setOpen((o) => { try { localStorage.setItem('nova-diary-closed', o ? '1' : '0') } catch {} return !o })

  // só os dias escritos, mais hoje (para começar com um clique) e o dia aberto agora
  const today = dayKey(new Date())
  const written = [...diary.entries()].filter(([, n]) => plain(n.content).trim()).map(([k]) => k)
  const keys = [...new Set([today, ...written, ...(state?.diary ? [state.diary] : [])])].sort().reverse()
  const shown = all ? keys : keys.slice(0, SHOW)
  const older = keys.length - SHOW

  return (
    <>
      <button type="button" className={'nav-section diary-head' + (open ? ' open' : '')} aria-expanded={open} onClick={toggle}>
        {t('diary.title')} <ChevronRight size={13} />
      </button>
      {open && (
        <div className="diary-list">
          {shown.map((k) => {
            const note = diary.get(k)
            const on = note ? pathname === `/note/${note.id}` : state?.diary === k
            const own = note?.title && note.title !== diaryTitle(k, 'pt') && note.title !== diaryTitle(k, 'en') ? note.title : ''
            return (
              <Link
                key={k}
                to={note ? `/note/${note.id}` : `/diary/${k}`}
                className={'nav-item diary-day' + (on ? ' active' : '') + (note || on ? '' : ' empty')}
                aria-current={on ? 'page' : undefined}
                onContextMenu={note ? (e) => onContextMenu(e, note.id) : undefined}
              >
                <span className="diary-num">{+k.slice(8)}</span>
                <span className="title">{shortDay(k, lang, t)}{own && <small>{own}</small>}</span>
              </Link>
            )
          })}
          {older > 0 && <button type="button" className="nav-item diary-more" onClick={() => setAll((a) => !a)}>{all ? t('diary.less') : t('diary.more', { n: older })}</button>}
        </div>
      )}
    </>
  )
}
