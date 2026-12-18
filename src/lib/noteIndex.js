import { useSyncExternalStore } from 'react'

// Notas conhecidas pelo app (as da sidebar e as compartilhadas), por id.
// O App publica a lista; as menções de página leem daqui título, emoji e conteúdo atuais.
let byId = new Map()
const subs = new Set()

export function publishNotes(...lists) {
  byId = new Map(lists.flat().map((n) => [n.id, n]))
  subs.forEach((f) => f())
}
export const noteById = (id) => byId.get(id)

const subscribe = (f) => {
  subs.add(f)
  return () => subs.delete(f)
}
export const useNote = (id) => useSyncExternalStore(subscribe, () => byId.get(id))

// resumo dos checks de uma nota que só tem checklist (títulos e linhas vazias valem); senão null
export function checklistOf(content) {
  const lines = String(content || '').split('\n').map((l) => l.trim()).filter(Boolean)
  const items = []
  for (const l of lines) {
    const m = /^[-*+]\s+\[( |x|X)\]\s*(.*)$/.exec(l)
    if (m) items.push({ done: m[1] !== ' ', text: m[2].replace(/[*_`~]/g, '').trim() })
    else if (!/^#{1,6}\s/.test(l)) return null
  }
  return items.length ? items : null
}
