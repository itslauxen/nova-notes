import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { useExit } from '../lib/useExit'

// Seletor de emojis: busca por nome (pt e en), categorias e recentes. Clique escolhe; Esc/fora fecha.
// A base completa (emoji-data.json, gerada por scripts/gen-emoji.cjs) só é baixada ao abrir.
const START = '📄 📝 ✅ ⭐ 🎯 🔥 💡 🚀 📌 ❤️ 🎵 💪 🧠 📚 ☕ 🏠'.split(' ')
const TABS = { frequent: '🕘', faces: '😀', gestures: '👋', nature: '🌿', food: '🍎', travel: '✈️', activities: '⚽', objects: '💡', symbols: '❤️', flags: '🏳️' }
const KEY = 'nova:emoji-recent'
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const recents = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] }
}

export default function EmojiPicker({ onPick, onClose }) {
  const { t, lang } = useLang()
  const ref = useRef(null)
  const body = useRef(null)
  const [data, setData] = useState(null)
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('frequent')
  const [recent] = useState(recents)
  useExit(ref)
  useEffect(() => {
    let alive = true
    import('../lib/emoji-data.json').then((m) => alive && setData(m.default))
    return () => { alive = false }
  }, [])
  useEffect(() => {
    // clique fora fecha; o botão que abre (mesmo .emoji-wrap) cuida do próprio toggle
    const onDown = (e) => { if (!ref.current?.parentElement.contains(e.target)) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [onClose])

  const name = (e) => (lang === 'en' ? e[2] : e[1])
  const frequent = useMemo(() => {
    const all = new Map((data || []).flatMap((g) => g.e).map((e) => [e[0], e]))
    return [...new Set([...recent, ...START])].slice(0, 16).map((c) => all.get(c) || [c, '', '', ''])
  }, [data, recent])
  const groups = useMemo(() => [{ k: 'frequent', e: frequent }, ...(data || [])], [data, frequent])
  const found = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    if (!words.length || !data) return null
    // quem tem a palavra no nome vem antes de quem só a tem nos termos relacionados
    const byName = [], byTag = []
    for (const g of data) for (const e of g.e) {
      const nome = norm(`${e[1]} ${e[2]}`)
      if (words.every((w) => nome.includes(w))) byName.push(e)
      else if (words.every((w) => nome.includes(w) || e[3].includes(w))) byTag.push(e)
    }
    return [...byName, ...byTag].slice(0, 160)
  }, [q, data])

  const pick = (c) => {
    try { localStorage.setItem(KEY, JSON.stringify([c, ...recent.filter((r) => r !== c)].slice(0, 16))) } catch { /* sem armazenamento */ }
    onPick(c)
  }
  const go = (k) => {
    setTab(k)
    const el = body.current?.querySelector(`[data-group="${k}"]`)
    if (el) body.current.scrollTop = el.offsetTop
  }
  // a aba acesa acompanha a rolagem
  const onScroll = () => {
    const top = body.current.scrollTop + 12
    let cur = 'frequent'
    for (const el of body.current.querySelectorAll('[data-group]')) if (el.offsetTop <= top) cur = el.dataset.group
    setTab(cur)
  }
  const grid = (items, k) => (
    <div className="emoji-grid">
      {items.map((e, i) => (
        <button key={k + i} type="button" className="emoji-opt" title={name(e) || undefined} aria-label={name(e) || e[0]} onClick={() => pick(e[0])}>{e[0]}</button>
      ))}
    </div>
  )

  return (
    <div className="emoji-picker" ref={ref} onMouseDown={(e) => { if (e.target.tagName !== 'INPUT') e.preventDefault() }}>
      <label className="emoji-search">
        <Search size={14} />
        <input
          autoFocus
          value={q}
          placeholder={t('emoji.search')}
          aria-label={t('emoji.search')}
          onChange={(e) => { setQ(e.target.value); if (body.current) body.current.scrollTop = 0 }}
          onKeyDown={(e) => { if (e.key === 'Enter' && found?.[0]) { e.preventDefault(); pick(found[0][0]) } }}
        />
      </label>
      {!found && (
        <div className="emoji-tabs" role="tablist">
          {groups.map((g) => (
            <button key={g.k} type="button" role="tab" aria-selected={tab === g.k} className={tab === g.k ? 'on' : ''} title={t(`emoji.${g.k}`)} aria-label={t(`emoji.${g.k}`)} onClick={() => go(g.k)}>{TABS[g.k]}</button>
          ))}
        </div>
      )}
      <div className="emoji-body" ref={body} onScroll={found ? undefined : onScroll}>
        {found ? (
          found.length ? grid(found, 'q') : <div className="emoji-empty">{t('emoji.none')}</div>
        ) : (
          groups.map((g) => (
            <div className="emoji-group" key={g.k} data-group={g.k}>
              <div className="emoji-group-label">{t(`emoji.${g.k}`)}</div>
              {grid(g.e, g.k)}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
