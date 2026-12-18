import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { dayKey, getCalendars, monthEvents } from '../lib/calendar'

export const hour = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// agenda do mês, com busca de novo quando a pessoa volta para a aba ou liga outra agenda
export function useMonthEvents(y, m) {
  const [state, setState] = useState({ days: {}, failed: [], linked: getCalendars().length > 0 })
  useEffect(() => {
    let on = true
    setState((s) => ({ ...s, days: {} }))
    const load = () => monthEvents(y, m, (d) => on && setState({ ...d, linked: getCalendars().length > 0 }))
    const back = () => document.visibilityState === 'visible' && load()
    load()
    window.addEventListener('nova:calendars', load)
    document.addEventListener('visibilitychange', back)
    return () => {
      on = false
      window.removeEventListener('nova:calendars', load)
      document.removeEventListener('visibilitychange', back)
    }
  }, [y, m])
  return state
}

// Calendário do mês, do tamanho do espaço que houver: agenda do Google, hábitos feitos e diário de cada dia.
// Puxar de lado troca de mês (lib/useMonthPull); clicar escolhe o dia.
export default function MonthCalendar({ y, m, day, habits, diary, events, pull, onOpen }) {
  const { t } = useLang()
  const MONTHS = t('habits.months').split(',')
  const n = new Date(y, m + 1, 0).getDate()
  const lead = new Date(y, m, 1).getDay()
  const weeks = Math.ceil((lead + n) / 7)
  const today = dayKey(new Date())
  // quantos eventos e emojis cabem num dia (no celular eles viram sinais, com limite no CSS)
  const grid = useRef(null)
  const [fit, setFit] = useState({ lines: 3, icons: 5, tight: false })
  useLayoutEffect(() => {
    const measure = () => {
      const c = grid.current?.querySelector('.month-day')
      if (!c) return
      const dots = window.matchMedia('(max-width: 760px)').matches
      const lines = dots ? 3 : Math.max(1, Math.floor((c.clientHeight - 62) / 20))
      const icons = dots ? (c.clientWidth < 40 ? 2 : 3) : Math.max(1, Math.floor((c.clientWidth - 14) / 20))
      const tight = c.clientWidth < 104 // estreito: o nome do evento vale mais que a hora
      setFit((f) => (f.lines === lines && f.icons === icons && f.tight === tight ? f : { lines, icons, tight }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(grid.current)
    return () => ro.disconnect()
  }, [weeks])

  return (
    <section className="month-cal" ref={pull} aria-label={`${MONTHS[m]} ${y}`}>
      <div className="habit-days">
        <div className="month-grid" ref={grid} style={{ '--weeks': weeks }}>
          {t('calendar.weekdays').split(',').map((w) => <span key={w} className="month-wd">{w.slice(0, 3)}</span>)}
          {Array.from({ length: n }, (_, i) => {
            const k = dayKey(new Date(y, m, i + 1))
            const list = events.days[k] || []
            const done = habits.filter((h) => h.log?.[k])
            const note = diary.get(k)
            const evs = Math.min(list.length, fit.lines)
            const icons = done.length > fit.icons ? fit.icons - 1 : done.length
            return (
              <button
                key={k}
                className={'month-day' + (k === today ? ' today' : k < today ? ' past' : '') + (k === day ? ' picked' : '')}
                style={i ? undefined : { gridColumnStart: lead + 1 }}
                onClick={() => onOpen(k)}
                aria-current={k === today ? 'date' : undefined}
                aria-pressed={k === day}
                aria-label={[i + 1, list.length && t('calendar.nEvents', { n: list.length }), done.length && t('calendar.nHabits', { n: done.length }), note && t('diary.title')].filter(Boolean).join(', ')}
              >
                <span className="month-top"><b>{i + 1}</b>{list.length > evs && <span className="month-more">+{list.length - evs}</span>}{note && <BookOpen size={13} />}</span>
                <span className="month-events">
                  {list.slice(0, evs).map((e) => (
                    <span key={e.cal + e.id} className={`month-ev c${e.cal % 4}` + (e.allDay ? ' all' : '')}>
                      {!e.allDay && !e.more && !fit.tight && <time>{hour(e.start)}</time>}<span>{e.title || t('calendar.noTitle')}</span>
                    </span>
                  ))}
                </span>
                {done.length > 0 && <span className="month-habits">{done.slice(0, icons).map((h) => <span key={h.id}>{h.emoji || '✅'}</span>)}{done.length > icons && <small>+{done.length - icons}</small>}</span>}
              </button>
            )
          })}
        </div>
      </div>
      {/* aparece no vão que se abre ao puxar */}
      <div className="month-pull prev" aria-hidden="true"><span><ChevronLeft size={17} /></span>{MONTHS[(m + 11) % 12].slice(0, 3)}</div>
      <div className="month-pull next" aria-hidden="true"><span><ChevronRight size={17} /></span>{MONTHS[(m + 1) % 12].slice(0, 3)}</div>
    </section>
  )
}
