// Vídeos do YouTube: reconhece o link, confere no oEmbed se o vídeo existe e
// escreve/lê a forma em Markdown do cartão, que continua sendo um link legível
// onde o cartão não existe (app do iPhone, MCP):  [▶ Título · Canal](https://www.youtube.com/watch?v=ID)

const HOSTS = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com',
])
const ID = /^[\w-]{11}$/

// id do vídeo, ou null se não for um link de vídeo do YouTube
export function videoId(raw) {
  let u
  try { u = new URL(String(raw || '').trim()) } catch { return null }
  if (!/^https?:$/.test(u.protocol) || !HOSTS.has(u.hostname.toLowerCase())) return null
  const parts = u.pathname.split('/').filter(Boolean)
  let id = null
  if (u.hostname.toLowerCase().endsWith('youtu.be')) id = parts[0]
  else if (parts[0] === 'watch') id = u.searchParams.get('v')
  else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1]
  return id && ID.test(id) ? id : null
}

export const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`
export const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

// título e canal pelo oEmbed; null se o vídeo não existe (ou é privado)
const cache = new Map()
export function videoInfo(id) {
  if (!ID.test(id || '')) return Promise.resolve(null)
  if (!cache.has(id)) {
    const p = fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(id))}`)
      .then(async (r) => {
        if (!r.ok) return null
        const d = await r.json()
        return { id, title: String(d.title || '').slice(0, 300), author: String(d.author_name || '').slice(0, 120) }
      })
      .catch(() => {
        cache.delete(id) // sem rede: tenta de novo da próxima vez
        return undefined
      })
    cache.set(id, p)
  }
  return cache.get(id)
}

const SEP = ' · '
const escMd = (s) => String(s || '').replace(/[\\[\]]/g, '\\$&').replace(/\s+/g, ' ').trim()

export function videoMarkdown({ id, title, author }) {
  const label = escMd(title) + (author ? SEP + escMd(author) : '')
  return `[▶ ${label || 'YouTube'}](${watchUrl(id)})`
}

// texto do link "▶ Título · Canal" -> { title, author }
export function splitLabel(text) {
  const s = String(text || '').replace(/^▶\s*/, '').trim()
  const i = s.lastIndexOf(SEP)
  return i > 0 ? { title: s.slice(0, i), author: s.slice(i + SEP.length) } : { title: s, author: '' }
}

// linhas de vídeo no Markdown que a IA escreveu: só viram cartão as que existem;
// as outras ficam como link comum (ou somem, se nem link válido são)
const LINE = /^[ \t]*\[▶([^\]\n]*)\]\((\S+?)\)[ \t]*$/gm
export async function checkVideos(md) {
  const found = [...String(md || '').matchAll(LINE)]
  if (!found.length) return md
  const infos = await Promise.all(found.map((m) => { const id = videoId(m[2]); return id ? videoInfo(id) : null }))
  let out = md
  found.forEach((m, i) => {
    const info = infos[i]
    const id = videoId(m[2])
    const repl = info ? videoMarkdown(info) : info === undefined && id ? videoMarkdown({ id, ...splitLabel(m[1]) }) : `[${splitLabel(m[1]).title || m[2]}](${m[2]})`
    out = out.replace(m[0], repl)
  })
  return out
}
