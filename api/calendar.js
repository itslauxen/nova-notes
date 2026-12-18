// Função serverless (Vercel) — lê agendas do Google pelo endereço iCal e devolve os eventos
// de um período. O navegador não consegue buscar esse endereço direto (CORS). Nada é guardado.
import ICAL from 'ical.js'

const MAX = 5 // agendas por pedido
const MAX_BYTES = 12 * 1024 * 1024

// só o endereço iCal do Google: a função não pode servir para buscar qualquer site
export function icalUrl(raw) {
  try {
    const u = new URL(String(raw).trim().replace(/^webcal:/i, 'https:'))
    const ok = u.protocol === 'https:' && u.hostname === 'calendar.google.com' && !u.port && /^\/calendar\/ical\/.+\.ics$/.test(u.pathname)
    return ok ? `https://calendar.google.com${u.pathname}` : null
  } catch {
    return null
  }
}

// dia inteiro vira 'AAAA-MM-DD'; com hora, o instante exato em UTC
const when = (t) => (t.isDate ? t.toString() : t.toJSDate().toISOString())

export function readEvents(text, from, to) {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const z of root.getAllSubcomponents('vtimezone')) {
    const zone = new ICAL.Timezone(z)
    if (!ICAL.TimezoneService.has(zone.tzid)) ICAL.TimezoneService.register(zone)
  }
  const out = []
  const add = (ev, start, end) => {
    if (ev.component.getFirstPropertyValue('status') === 'CANCELLED') return
    const a = start.toJSDate(), b = end ? end.toJSDate() : a
    if (a >= to || (b > a ? b <= from : b < from)) return
    out.push({ id: `${ev.uid}|${when(start)}`, title: ev.summary || '', start: when(start), end: when(end || start), allDay: start.isDate, place: ev.location || '' })
  }
  // repetições: as ocorrências alteradas (RECURRENCE-ID) pertencem ao evento principal
  const groups = new Map()
  for (const v of root.getAllSubcomponents('vevent')) {
    const uid = v.getFirstPropertyValue('uid')
    const g = groups.get(uid) || { main: null, changed: [] }
    if (v.hasProperty('recurrence-id')) g.changed.push(v)
    else g.main = v
    groups.set(uid, g)
  }
  for (const { main, changed } of groups.values()) {
    try {
      if (!main) { changed.forEach((v) => { const e = new ICAL.Event(v); add(e, e.startDate, e.endDate) }); continue }
      const ev = new ICAL.Event(main, { exceptions: changed })
      if (!ev.isRecurring()) { add(ev, ev.startDate, ev.endDate); continue }
      const it = ev.iterator()
      for (let n = it.next(), i = 0; n && i < 20000; n = it.next(), i++) {
        if (n.toJSDate() >= to) break
        const o = ev.getOccurrenceDetails(n)
        add(o.item, o.startDate, o.endDate)
      }
    } catch { /* um evento malformado não derruba a agenda */ }
  }
  return { name: root.getFirstPropertyValue('x-wr-calname') || '', events: out }
}

async function one(raw, from, to) {
  const url = icalUrl(raw)
  if (!url) return { error: 'url' }
  try {
    const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(9000) })
    if (!r.ok) return { error: r.status === 404 || r.status === 403 ? 'denied' : 'google' }
    const text = await r.text()
    if (text.length > MAX_BYTES || !text.startsWith('BEGIN:VCALENDAR')) return { error: 'google' }
    return readEvents(text, from, to)
  } catch {
    return { error: 'google' }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' })
  const { urls, from, to } = req.body || {}
  const a = new Date(from), b = new Date(to)
  if (!Array.isArray(urls) || !urls.length || !(b > a) || b - a > 100 * 86400000) return res.status(400).json({ error: 'Pedido inválido.' })
  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({ calendars: await Promise.all(urls.slice(0, MAX).map((u) => one(u, a, b))) })
}
