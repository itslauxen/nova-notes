import { dayKey, fromKey } from './calendar'

// Diário: uma nota comum por dia, marcada por uma tag que a interface esconde ("diary:2026-12-17").
const TAG = 'diary:'

export const diaryDate = (note) => note?.tags?.find((t) => t.startsWith(TAG))?.slice(TAG.length) || null
export const visibleTags = (tags) => (tags || []).filter((t) => !t.startsWith(TAG))
export const isDay = (k) => /^\d{4}-\d\d-\d\d$/.test(k || '') && dayKey(fromKey(k)) === k

const locale = (lang) => (lang === 'en' ? 'en-US' : 'pt-BR')
const up = (s) => s[0].toUpperCase() + s.slice(1)
export const diaryTitle = (k, lang) => fromKey(k).toLocaleDateString(locale(lang), { day: 'numeric', month: 'long', year: 'numeric' })
export const longDay = (k, lang) => up(fromKey(k).toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long' }))

// nome curto na sidebar: Hoje, Ontem, "Terça", "8 de dez."
export function shortDay(k, lang, t) {
  const today = new Date()
  const ago = Math.round((fromKey(dayKey(today)) - fromKey(k)) / 86400000)
  if (ago === 0) return t('diary.today')
  if (ago === 1) return t('diary.yesterday')
  const d = fromKey(k)
  if (ago > 1 && ago < 7) return up(d.toLocaleDateString(locale(lang), { weekday: 'long' }).replace('-feira', ''))
  return d.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() && { year: 'numeric' }) })
}

// a nota do dia, ainda fora do banco: só é criada quando a pessoa escreve
export const newDiary = (id, k, lang) => ({
  id, title: diaryTitle(k, lang), content: '', emoji: '📔', tags: [TAG + k],
  is_goal: false, is_agent: false, progress: 0, done: false, position: 0, parent_id: null,
})

// começo do texto sem marcação, para as prévias
export const plain = (md) => (md || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/^\s*([-*+]|\d+\.)\s+(\[[ x]\]\s*)?/gim, '').replace(/[#>*_`~|]/g, '').replace(/\s+/g, ' ').trim()
