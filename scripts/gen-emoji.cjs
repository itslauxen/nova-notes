// Gera src/lib/emoji-data.json a partir do emojibase (nomes em pt e en para a busca).
// Uso: numa pasta temporária, `npm i emojibase-data` e `node gen-emoji.cjs <caminho>/src/lib/emoji-data.json`
const enBy = Object.fromEntries(en.map((e) => [e.hexcode, e]))
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const GRUPOS = { 0: 'faces', 1: 'gestures', 3: 'nature', 4: 'food', 5: 'travel', 6: 'activities', 7: 'objects', 8: 'symbols', 9: 'flags' }
const out = Object.values(GRUPOS).map((k) => ({ k, e: [] }))
for (const e of pt.sort((a, b) => a.order - b.order)) {
  const k = GRUPOS[e.group]; if (!k || e.version >= 16) continue // os mais novos ainda aparecem como quadrado em muitos aparelhos
  const i = enBy[e.hexcode] || {}
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
  // termos de busca além dos dois nomes, sem repetir palavra
  const base = norm(`${e.label} ${i.label || ''}`)
  const extra = [...new Set([...(e.tags || []), ...(i.tags || [])].map(norm))].filter((t) => !base.includes(t)).join(' ')
  out.find((g) => g.k === k).e.push([e.emoji, cap(e.label), cap(i.label || e.label), extra])
}
require('fs').writeFileSync(process.argv[2], JSON.stringify(out))
console.log(out.map((g) => g.k + ' ' + g.e.length).join(', '))
