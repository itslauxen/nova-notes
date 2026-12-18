import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  DndContext, PointerSensor, useSensor, useSensors, closestCenter,
} from '@dnd-kit/core'
import {
  SortableContext, useSortable, rectSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Bell, Check, ChevronDown, ExternalLink, Flame, GripVertical, PenLine, Plus, X } from 'lucide-react'
import { hour } from './MonthCalendar'
import { useLang } from '../context/LanguageContext'
import { longDay, plain } from '../lib/diary'
import { keyOf, monthDone, streaks, weekDone } from '../lib/habitLog'
import { goalRange } from './HabitGoal'

// "2 de 3 na semana"; cumprido ao chegar no mínimo
function WeekGoal({ h, day }) {
  const { t } = useLang()
  if (!h.goal_min) return null
  const c = weekDone(h.log || {}, day)
  return <small className={'week-goal' + (c >= h.goal_min ? ' met' : '')}>{t('habits.goalWeek', { c, goal: goalRange(h, t) })}</small>
}

// um hábito: o orb marca o dia, o nome abre a nota (ou escolhe o hábito) e a alça abre o menu ou reordena
function HabitOrb({ h, day, menuOpen, onToggle, onOpen, onMenu }) {
  const { t } = useLang()
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: h.id })
  const on = !!h.log?.[day]
  const { current } = streaks(h.log || {})
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={'habit-orb' + (isDragging ? ' dragging' : '')}
    >
      {/* clique abre o menu; passando de 5 px vira arrasto, e o dnd-kit engole o clique ao soltar */}
      <button
        className="reorder-handle"
        title={t('habits.handle')}
        aria-label={t('habits.options', { name: h.name })}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(e) => onMenu(h.id, e)}
        {...listeners}
      ><GripVertical size={13} /></button>
      <button className={'orb-btn' + (on ? ' on' : '')} aria-pressed={on} aria-label={h.name} onClick={() => onToggle(h, day)}>
        <span className="orb">{h.emoji || '✅'}<span className="orb-check"><Check size={10} strokeWidth={3} /></span></span>
      </button>
      <button className="habit-name" onClick={() => onOpen(h)} title={h.note_id ? t('habits.openLinkedNote') : h.name}>
        <span>{h.name}</span>{h.note_id && <ExternalLink size={11} />}
      </button>
      <WeekGoal h={h} day={day} />
      {(current > 0 || h.notify) && (
        <span className="habit-tags">
          {current > 0 && <span title={t(current === 1 ? 'habits.day' : 'habits.days', { n: current })}><Flame size={11} />{current}</span>}
          {h.notify && <span title={t('habits.notifiesAt', { time: h.notify_time || '09:00' })}><Bell size={11} /></span>}
        </span>
      )}
    </div>
  )
}

// o mês de um hábito só: os números e os dias, que também marcam
function HabitMonth({ habits, habit, day, y, m, today, onPick, onToggle }) {
  const { t } = useLang()
  const log = habit.log || {}
  const n = new Date(y, m + 1, 0).getDate()
  const { best, current } = streaks(log)
  return (
    <section className="habit-one">
      <header>
        <span>{habit.emoji || '✅'}</span>
        <label>
          <select value={habit.id} onChange={(e) => onPick(e.target.value)} aria-label={t('habits.pick')}>
            {habits.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
          <ChevronDown size={14} />
        </label>
        <WeekGoal h={habit} day={day} />
      </header>
      <div className="habit-stats">
        {[[`${Math.round((monthDone(log, y, m) / n) * 100)}%`, t('habits.ofMonth')], [current, t('habits.currentStreak')], [best, t('habits.bestStreak')]].map(([v, label]) => (
          <div key={label}><b>{v}</b><span>{label}</span></div>
        ))}
      </div>
      <div className="cal-grid">
        {t('habits.weekdays').split(',').map((w, i) => <span key={i} className="cal-wd">{w}</span>)}
        {Array.from({ length: n }, (_, i) => {
          const k = keyOf(y, m, i + 1), on = !!log[k]
          return (
            <button
              key={k}
              className={'cal-cell' + (on ? ' on' : '') + (k === today ? ' today' : k > today ? ' future' : '')}
              style={i ? undefined : { gridColumnStart: new Date(y, m, 1).getDay() + 1 }}
              aria-pressed={on}
              onClick={() => onToggle(habit, k)}
            >{i + 1}</button>
          )
        })}
      </div>
    </section>
  )
}

// O dia escolhido: hábitos, o mês de um deles, a agenda e o diário.
// Fica ao lado do calendário; em telas estreitas abre num pop-up (onClose)
export default function DayPanel({ day, today, at, habits, picked, menuId, events, note, onToggle, onPick, onMenu, onMove, onAdd, onConnect, onClose }) {
  const { t, lang } = useLang()
  const navigate = useNavigate()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const list = events.days[day] || []
  const text = plain(note?.content)
  const one = useRef(null)
  const shown = useRef(picked?.id)
  useEffect(() => {
    if (shown.current === picked?.id) return
    shown.current = picked?.id
    one.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [picked?.id])

  return (
    <div className="day-panel">
      <header className="day-head">
        <h2>{longDay(day, lang)}</h2>
        {onClose && <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}><X size={17} /></button>}
      </header>

      <section className="day-habits">
        <div className="day-title">
          <h3>{t('habits.title')}{habits.length > 0 && <span>{habits.filter((h) => h.log?.[day]).length}/{habits.length}</span>}</h3>
          <button className="day-add" onClick={onAdd}><Plus size={14} /> {t('habits.habit')}</button>
        </div>
        {habits.length === 0 ? <p className="day-none">{t('habits.empty')}</p> : (
          <div className="day-scroll day-orbs">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => over && active.id !== over.id && onMove(active.id, over.id)}>
              <SortableContext items={habits.map((h) => h.id)} strategy={rectSortingStrategy}>
                {habits.map((h) => (
                  <HabitOrb
                    key={h.id} h={h} day={day} menuOpen={menuId === h.id}
                    onToggle={onToggle} onMenu={onMenu}
                    onOpen={() => (h.note_id ? navigate(`/note/${h.note_id}`) : onPick(h.id))}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </div>
        )}
      </section>

      {picked && <div ref={one} className="day-one"><HabitMonth habits={habits} habit={picked} day={day} y={at.y} m={at.m} today={today} onPick={onPick} onToggle={onToggle} /></div>}

      <section className="day-agenda">
        <h3>{t('calendar.title')}</h3>
        <div className="day-scroll">
          {list.map((e) => (
            <div key={e.cal + e.id} className="day-ev">
              <i className={'cal-dot c' + (e.cal % 4)} />
              <time>{e.allDay ? t('calendar.allDay') : `${e.more ? '…' : hour(e.start)} – ${hour(e.end)}`}</time>
              <div><b>{e.title || t('calendar.noTitle')}</b>{e.place && <small>{e.place}</small>}</div>
            </div>
          ))}
          {!list.length && (events.linked
            ? <p className="day-none">{t('calendar.free')}</p>
            : <button className="day-link" onClick={onConnect}>{t('calendar.connectGoogle')}</button>)}
          {events.failed.length > 0 && <p className="cal-error">{t('calendar.failed', { name: events.failed.join(', ') })}</p>}
        </div>
      </section>

      <button className={'day-diary' + (text ? '' : ' empty')} onClick={() => navigate(`/diary/${day}`)} aria-label={`${t('diary.title')}: ${text || t('diary.prompt')}`}>
        <PenLine size={15} />
        <span>{text || t('diary.prompt')}</span>
      </button>
    </div>
  )
}
