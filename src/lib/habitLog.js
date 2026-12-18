// contas sobre o registro de um hábito: { 'AAAA-MM-DD': true }
const pad = (n) => String(n).padStart(2, '0')
export const keyOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`

// dias seguidos, atravessando os meses. A atual conta até hoje (ou até ontem, se hoje ainda falta marcar)
export function streaks(log) {
  const marked = (t) => !!log[keyOf(t.getFullYear(), t.getMonth(), t.getDate())]
  const runBack = (t) => { let c = 0; while (marked(t)) { c++; t.setDate(t.getDate() - 1) } return c }
  const back = new Date()
  if (!marked(back)) back.setDate(back.getDate() - 1)
  const current = runBack(back)
  let best = 0
  for (const k of Object.keys(log)) {
    const [y, m, d] = k.split('-').map(Number)
    const next = new Date(y, m - 1, d + 1)
    if (!marked(next)) best = Math.max(best, runBack(new Date(y, m - 1, d))) // k é o fim de uma sequência
  }
  return { best, current }
}
// quantas vezes na semana (domingo a sábado) do dia k
export function weekDone(log, k) {
  const [y, m, d] = k.split('-').map(Number)
  const first = d - new Date(y, m - 1, d).getDay()
  let c = 0
  for (let i = 0; i < 7; i++) {
    const t = new Date(y, m - 1, first + i)
    if (log[keyOf(t.getFullYear(), t.getMonth(), t.getDate())]) c++
  }
  return c
}
export function monthDone(log, y, m) {
  const n = new Date(y, m + 1, 0).getDate()
  let c = 0
  for (let d = 1; d <= n; d++) if (log[keyOf(y, m, d)]) c++
  return c
}
