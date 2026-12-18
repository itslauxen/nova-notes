import { useEffect, useMemo, useRef, useState } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { habitsApi, notesApi } from '../lib/store'
import { useMonthPull } from '../lib/useMonthPull'
import { dayKey } from '../lib/calendar'
import { toast } from '../lib/toast'
import { diaryDate } from '../lib/diary'
import { useLang } from '../context/LanguageContext'
import EmojiPicker from '../components/EmojiPicker'
import Menu from '../components/Menu'
import Modal from '../components/Modal'
import MonthCalendar, { useMonthEvents } from '../components/MonthCalendar'
import DayPanel from '../components/DayPanel'
import CalendarConnect from '../components/CalendarConnect'
import PageHeader from '../components/PageHeader'
import { GoalField } from '../components/HabitGoal'
import Spinner from '../components/Spinner'

// largura em que o painel do dia cabe ao lado do calendário (a mesma em habits.css)
const WIDE = '(min-width: 1101px)'
// o banco ainda não tem as colunas do objetivo (falta rodar o supabase_schema.sql atual)
const noGoalColumn = (e) => ['PGRST204', '42703'].includes(e?.code) && /goal_/.test(e.message)

// próximo disparo (UTC, ISO) pra um horário 'HH:MM' no fuso local
const nextDaily = (time) => {
  const [hh, mm] = (time || '09:00').split(':').map(Number)
  const d = new Date()
  d.setHours(hh || 0, mm || 0, 0, 0)
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1)
  return d.toISOString()
}

function MonthNav({ months, at, onMove, onToday }) {
  const { t } = useLang()
  return (
    <div className="month-nav">
      <h2>{months[at.m]} <span>{at.y}</span></h2>
      <button className="icon-btn" onClick={() => onMove(-1)} aria-label={t('habits.prevMonth')}><ChevronLeft size={18} /></button>
      <button className="icon-btn" onClick={() => onMove(1)} aria-label={t('habits.nextMonth')}><ChevronRight size={18} /></button>
      {onToday && <button className="month-today" onClick={onToday}>{t('diary.today')}</button>}
    </div>
  )
}

export default function Habits() {
  const { t } = useLang()
  const MONTHS = t('habits.months').split(',')
  const [habits, setHabits] = useState([])
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [ref, setRef] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() } })
  const [menu, setMenu] = useState(null) // { id, x, y }
  const [editing, setEditing] = useState(null)
  const [draft, setDraft] = useState(null) // hábito novo: só vai para o banco ao concluir
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [pickedId, setPicked] = useState(null) // hábito do calendário pequeno; sem escolha, o primeiro
  const [day, setDay] = useState(() => dayKey(new Date())) // dia aberto no painel
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  const [sheet, setSheet] = useState(false) // o painel como pop-up, nas telas estreitas
  const [connect, setConnect] = useState(false) // ligar o Google Agenda
  const creating = useRef(false)

  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => { setWide(mq.matches); setSheet(false); setMenu(null) }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const refresh = () =>
    habitsApi.list()
      .then((h) => { setHabits(h); setError(null) })
      .catch((e) => { console.error('[NOVA] erro hábitos:', e); setError(e.message || String(e)) })
      .finally(() => setLoading(false))

  useEffect(() => { refresh(); notesApi.list().then(setNotes).catch(() => {}) }, [])

  const events = useMonthEvents(ref.y, ref.m)
  const diary = useMemo(() => new Map(notes.filter(diaryDate).map((n) => [diaryDate(n), n])), [notes])

  const today = dayKey(new Date())
  const move = (delta) => setRef((r) => { const d = new Date(r.y, r.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const pull = useRef(null)
  const go = useMonthPull(pull, { month: !loading && `${ref.y}-${ref.m}`, onMove: move })
  const goToday = () => {
    const d = new Date()
    setRef({ y: d.getFullYear(), m: d.getMonth() })
    setDay(today)
  }
  const openDay = (k) => { setDay(k); setSheet(!wide) }

  const add = () => setDraft({ name: '', emoji: '✅', note_id: null, notify: false })
  const closeEdit = () => { setEmojiOpen(false); setEditing(null); setDraft(null) }
  const finish = async () => {
    if (!draft) return closeEdit()
    if (creating.current) return
    creating.current = true
    try {
      const { goal_min, goal_max, ...rest } = { ...draft, name: draft.name.trim() || t('habits.habit'), position: habits.length }
      const h = await habitsApi.create(goal_min ? { ...rest, goal_min, goal_max } : rest).catch((e) => {
        if (!noGoalColumn(e)) throw e
        toast(t('habits.goalNotSaved'), { duration: 9000 })
        return habitsApi.create(rest)
      })
      setHabits((hs) => [...hs, h])
      closeEdit()
    } catch (e) {
      toast(e.message || String(e)) // segue aberto para tentar de novo
    } finally {
      creating.current = false
    }
  }
  const patch = async (id, p) => {
    if (!id) return setDraft((d) => ({ ...d, ...p }))
    setHabits((hs) => hs.map((h) => (h.id === id ? { ...h, ...p } : h)))
    try {
      await habitsApi.update(id, p)
    } catch (e) {
      if (!noGoalColumn(e)) throw e
      setHabits((hs) => hs.map((h) => (h.id === id ? { ...h, goal_min: null, goal_max: null } : h)))
      toast(t('habits.goalNotSaved'), { duration: 9000 })
    }
  }
  const toggleDay = (h, k) => {
    const log = { ...(h.log || {}) }
    if (log[k]) delete log[k]; else log[k] = true
    patch(h.id, { log })
  }
  const remove = async (id) => { setMenu(null); await habitsApi.remove(id); refresh() }

  // notificação diária por hábito
  const setNotify = (h, on) => {
    if (on) {
      const time = h.notify_time || '09:00'
      patch(h.id, { notify: true, notify_time: time, notify_next_at: nextDaily(time) })
    } else {
      patch(h.id, { notify: false, notify_next_at: null })
    }
  }
  const setNotifyTime = (h, time) => patch(h.id, { notify_time: time, notify_next_at: nextDaily(time) })

  const openMenu = (id, e) => {
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    setMenu((cur) => (cur?.id === id ? null : { id, x: r.left, y: r.bottom + 4 }))
  }

  const reorder = async (id, overId) => {
    const oldI = habits.findIndex((h) => h.id === id)
    const newI = habits.findIndex((h) => h.id === overId)
    const reordered = arrayMove(habits, oldI, newI)
    setHabits(reordered.map((h, i) => ({ ...h, position: i }))) // senão o próximo arrasto compara com a posição velha
    await Promise.all(reordered.map((h, i) => (h.position === i ? null : habitsApi.update(h.id, { position: i }))))
  }

  if (loading) return (
    <div className="panel" style={{ display: 'grid', placeItems: 'center' }}>
      <Spinner inline />
    </div>
  )

  const menuHabit = menu && habits.find((h) => h.id === menu.id)
  const edited = draft || (editing && habits.find((h) => h.id === editing))
  const here = today.slice(0, 7) === dayKey(new Date(ref.y, ref.m, 1)).slice(0, 7)
  const closeSheet = () => (menu ? setMenu(null) : setSheet(false))
  const panel = (
    <DayPanel
      day={day} today={today} at={ref} habits={habits} events={events} note={diary.get(day)}
      picked={habits.find((h) => h.id === pickedId) || habits[0]} menuId={menu?.id}
      onToggle={toggleDay} onPick={setPicked} onMenu={openMenu} onMove={reorder} onAdd={add}
      onConnect={() => setConnect(true)} onClose={wide ? undefined : closeSheet}
    />
  )

  return (
    <div className="panel habits-page">
      <PageHeader title={t('nav.habits')}>
        <MonthNav months={MONTHS} at={ref} onMove={go} onToday={here && day === today ? null : goToday} />
        {!wide && (
          <button className="btn-primary" onClick={() => openDay(today)}>
            <CheckCheck size={15} /> {t('habits.title')}{habits.length > 0 && ` ${habits.filter((h) => h.log?.[today]).length}/${habits.length}`}
          </button>
        )}
      </PageHeader>

      {error && (
        <div className="habit-error">
          <strong>{t('habits.loadFail')}</strong>
          <p>{error}</p>
          <p>{t('habits.errHint1')} <code>supabase_schema.sql</code> {t('habits.errHint2')} <code>habits</code>{t('habits.errHint3')}</p>
        </div>
      )}

      <div className="routine">
        <MonthCalendar y={ref.y} m={ref.m} day={wide && day} habits={habits} diary={diary} events={events} pull={pull} onOpen={openDay} />
        {wide && <aside>{panel}</aside>}
      </div>
      {/* sai de cena enquanto outro popup está aberto: um Esc fecha um só */}
      {sheet && !edited && !connect && <Modal label={t('habits.title')} onClose={closeSheet}>{panel}</Modal>}

      {menuHabit && (
        <Menu key={menuHabit.id} x={menu.x} y={menu.y} className="habit-menu" onClose={() => setMenu(null)}>
          <button onClick={() => { setEditing(menuHabit.id); setMenu(null) }}><Pencil size={14} /> {t('common.edit')}</button>
          <button onClick={() => { setPicked(menuHabit.id); setMenu(null) }}><CalendarDays size={14} /> {t('habits.viewIsolated')}</button>
          <button className="danger" onClick={() => remove(menuHabit.id)}><Trash2 size={14} /> {t('common.delete')}</button>
        </Menu>
      )}

      {connect && (
        <Modal label={t('calendar.connectGoogle')} onClose={() => setConnect(false)}>
          <div className="modal-title">{t('calendar.connectGoogle')}</div>
          <CalendarConnect onAdded={() => setConnect(false)} />
        </Modal>
      )}

      {edited && (
        <Modal label={t(draft ? 'habits.habit' : 'habits.editHabit')} onClose={() => (emojiOpen ? setEmojiOpen(false) : closeEdit())}>
          <div className="habit-edit">
            <div className="habit-edit-head">
              <div className="emoji-wrap">
                <button className="orb" onClick={() => setEmojiOpen((o) => !o)} aria-label={t('habits.changeEmoji')}>{edited.emoji || '✅'}</button>
                {emojiOpen && (
                  <EmojiPicker onPick={(e) => { patch(edited.id, { emoji: e }); setEmojiOpen(false) }} onClose={() => setEmojiOpen(false)} />
                )}
              </div>
              <input
                className="habit-edit-name"
                autoFocus
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish() }}
                value={edited.name}
                onChange={(e) => patch(edited.id, { name: e.target.value })}
                placeholder={t('habits.habitName')}
                aria-label={t('habits.habitName')}
              />
            </div>
            <GoalField habit={edited} onChange={(p) => patch(edited.id, p)} />
            <label className="habit-edit-row">
              <span>{t('habits.linkNote')}</span>
              <select value={edited.note_id || ''} onChange={(e) => patch(edited.id, { note_id: e.target.value || null })}>
                <option value="">{t('habits.none')}</option>
                {notes.filter((nt) => !diaryDate(nt)).map((nt) => <option key={nt.id} value={nt.id}>{nt.emoji} {nt.title || t('common.untitled')}</option>)}
              </select>
            </label>
            <div className="habit-edit-row">
              <label htmlFor="habit-notify">{t('habits.notifyDaily')}</label>
              {edited.notify && <input type="time" value={edited.notify_time || '09:00'} aria-label={t('habits.notifyDaily')} onChange={(e) => setNotifyTime(edited, e.target.value)} />}
              <input id="habit-notify" className="switch" type="checkbox" role="switch" checked={!!edited.notify} onChange={(e) => setNotify(edited, e.target.checked)} />
            </div>
            {edited.notify && <p className="habit-edit-hint">{t('habits.notifyHint')}</p>}
            <div className="modal-actions">
              <button className="btn-primary" onClick={finish}>{t('common.finish')}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
