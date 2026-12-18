// Google Agenda (só leitura) pelo endereço secreto iCal de cada agenda. Ver api/calendar.js.
const STORAGE = 'nova-calendars' // [{ url, name }]
const FRESH = 5 * 60000 // ms até buscar de novo o mesmo mês

export function getCalendars() {
  try { return JSON.parse(localStorage.getItem(STORAGE) || '[]') } catch { return [] }
}
export function setCalendars(list) {
  try { localStorage.setItem(STORAGE, JSON.stringify(list)) } catch {}
  cache.clear()
  window.dispatchEvent(new Event('nova:calendars'))
}

const cache = new Map() // mês -> { at, data }

async function ask(urls, from, to) {
  const r = await fetch('/api/calendar', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ urls, from: from.toISOString(), to: to.toISOString() }),
  })
  const data = await r.json().catch(() => null)
  if (!r.ok || !data?.calendars) throw new Error('google')
  return data.calendars
}

// confere um endereço antes de guardar; devolve { name } ou lança 'url' | 'denied' | 'google'
export async function checkCalendar(url) {
  const now = new Date()
  const [c] = await ask([url], now, new Date(now.getTime() + 86400000))
  if (c.error) throw new Error(c.error)
  return { name: c.name }
}

const pad = (n) => String(n).padStart(2, '0')
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }

// separa por dia; o que atravessa a meia-noite aparece em todos os dias que toca
function byDay(calendars) {
  const days = {}
  calendars.forEach((c, cal) => c.events?.forEach((e) => {
    const start = e.allDay ? fromKey(e.start) : new Date(e.start)
    const end = e.allDay ? fromKey(e.end) : new Date(e.end)
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    for (let i = 0; i < 62 && (i === 0 || d < end); i++) {
      (days[dayKey(d)] ||= []).push({ ...e, cal, start, end, more: i > 0 })
      d.setDate(d.getDate() + 1)
    }
  }))
  for (const list of Object.values(days)) list.sort((a, b) => b.allDay - a.allDay || a.start - b.start)
  return days
}

// eventos do mês por dia: { days, failed }. Com cache: devolve na hora o que já tem
export async function monthEvents(y, m, onData) {
  const list = getCalendars()
  if (!list.length) return onData({ days: {}, failed: [] })
  const key = `${y}-${m}`
  const hit = cache.get(key)
  if (hit) onData(hit.data)
  if (hit && Date.now() - hit.at < FRESH) return
  try {
    const res = await ask(list.map((c) => c.url), new Date(y, m, 1), new Date(y, m + 1, 1))
    const data = { days: byDay(res), failed: list.filter((_, i) => res[i]?.error).map((c) => c.name) }
    cache.set(key, { at: Date.now(), data })
    onData(data)
  } catch {
    if (!hit) onData({ days: {}, failed: list.map((c) => c.name) })
  }
}
