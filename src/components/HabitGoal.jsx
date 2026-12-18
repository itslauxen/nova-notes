import { Minus, Plus } from 'lucide-react'
import { useLang } from '../context/LanguageContext'

// objetivo da semana: goal_min e goal_max, de 1 a 7 (iguais = fixo, vazios = sem objetivo)
export const goalRange = (h, t) => (h.goal_min === h.goal_max ? String(h.goal_min) : t('habits.goalRange', { min: h.goal_min, max: h.goal_max }))

function Stepper({ value, min, max, label, onChange }) {
  const { t } = useLang()
  return (
    <span className="stepper" role="group" aria-label={label}>
      <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={t('habits.goalLess')}><Minus size={14} /></button>
      <output>{value}</output>
      <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={t('habits.goalMore')}><Plus size={14} /></button>
    </span>
  )
}

export function GoalField({ habit, onChange }) {
  const { t } = useLang()
  const { goal_min: min, goal_max: max } = habit
  const mode = !min ? 'none' : min === max ? 'fixed' : 'range'
  const set = (a, b = a) => onChange({ goal_min: a, goal_max: b })
  const pick = {
    none: () => set(null),
    fixed: () => set(min || 3),
    range: () => { const a = Math.min(min || 3, 5); set(a, a + 2) },
  }
  return (
    <div className="habit-goal">
      <span id="habit-goal">{t('habits.goal')}</span>
      <div className="seg" role="group" aria-labelledby="habit-goal">
        {['none', 'fixed', 'range'].map((k) => (
          <button key={k} type="button" className={'seg-btn' + (mode === k ? ' on' : '')} aria-pressed={mode === k} onClick={() => mode !== k && pick[k]()}>{t(`habits.goal.${k}`)}</button>
        ))}
      </div>
      {mode === 'fixed' && <p><Stepper value={min} min={1} max={7} label={t('habits.goal')} onChange={(v) => set(v)} /> {t(min === 1 ? 'habits.goalTime' : 'habits.goalTimes')}</p>}
      {mode === 'range' && (
        <p>
          {t('habits.goalFrom')} <Stepper value={min} min={1} max={max - 1} label={t('habits.goalMin')} onChange={(v) => set(v, max)} />
          {t('habits.goalTo')} <Stepper value={max} min={min + 1} max={7} label={t('habits.goalMax')} onChange={(v) => set(min, v)} /> {t('habits.goalTimes')}
        </p>
      )}
    </div>
  )
}
