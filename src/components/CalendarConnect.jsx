import { useEffect, useState } from 'react'
import { CalendarDays, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'
import { checkCalendar, getCalendars, setCalendars } from '../lib/calendar'

// Ligar agendas do Google pelo endereço secreto iCal (Configurações e página de Hábitos)
export default function CalendarConnect({ onAdded }) {
  const { t } = useLang()
  const { user, updateCalendars } = useAuth()
  const [list, setList] = useState(getCalendars)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const on = () => setList(getCalendars())
    window.addEventListener('nova:calendars', on)
    return () => window.removeEventListener('nova:calendars', on)
  }, [])

  const save = async (next) => {
    setCalendars(next)
    if (!user) return
    const { error } = await updateCalendars(next)
    if (error) throw new Error('save')
  }
  const add = async (e) => {
    e.preventDefault()
    const u = url.trim()
    if (!u || busy) return
    setError('')
    if (list.some((c) => c.url === u)) return setError(t('calendar.already'))
    setBusy(true)
    try {
      const { name } = await checkCalendar(u)
      await save([...getCalendars(), { url: u, name: name || t('calendar.google') }])
      setUrl('')
      onAdded?.()
    } catch (err) {
      setError(t(['url', 'denied', 'save'].includes(err.message) ? `calendar.err.${err.message}` : 'calendar.err.google'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cal-connect">
      {list.map((c, i) => (
        <div className="cal-linked" key={c.url}>
          <i className={'cal-dot c' + (i % 4)} />
          <span>{c.name}</span>
          <button className="icon-btn sm" onClick={() => save(list.filter((x) => x.url !== c.url)).catch(() => setError(t('calendar.err.save')))} title={t('calendar.remove')} aria-label={`${t('calendar.remove')}: ${c.name}`}><X size={14} /></button>
        </div>
      ))}
      <ol>
        <li>{t('calendar.step1')} <a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener">{t('calendar.step1Link')}</a>.</li>
        <li>{t('calendar.step2')}</li>
        <li>{t('calendar.step3')}</li>
      </ol>
      <form className="settings-inline" onSubmit={add}>
        <input className="field" type="password" autoComplete="off" placeholder="https://calendar.google.com/calendar/ical/…" aria-label={t('calendar.address')} value={url} onChange={(e) => { setUrl(e.target.value); setError('') }} />
        <button className="btn-primary" disabled={busy || !url.trim()}><CalendarDays size={14} /> {t(busy ? 'calendar.connecting' : 'calendar.connect')}</button>
      </form>
      {error && <p className="cal-error" role="alert">{error}</p>}
      <p className="hint">{t('calendar.private')}</p>
    </div>
  )
}
