// Prévia de link: lê título, descrição e imagem da página (api/preview.js) e
// escreve/lê a forma em Markdown do cartão, que continua sendo um link legível
// onde o cartão não existe (app do iPhone, MCP):  [🔗 Título · site.com](https://… "descrição")
import { videoId } from './youtube'

// link de página que pode virar cartão (vídeo do YouTube e notas do próprio app têm cartão próprio)
export function previewUrl(raw) {
  let u
  try { u = new URL(String(raw || '').trim()) } catch { return null }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || u.port || u.username) return null
  if (videoId(u.href) || (typeof location !== 'undefined' && u.origin === location.origin)) return null
  return u.href
}

export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

// dados da página; null se ela não existe ou não deixa ler; undefined se foi a rede que falhou
const KEY = 'nova:link-preview'
const DAYS = 7 * 864e5
const cache = new Map()
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
export function cachedPreview(url) {
  const hit = stored()[url]
  return hit && Date.now() - hit.at < DAYS ? hit.info : undefined
}
function keep(url, info) {
  try {
    const all = Object.entries({ ...stored(), [url]: { at: Date.now(), info } }).sort((a, b) => b[1].at - a[1].at).slice(0, 150)
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all)))
  } catch { /* sem armazenamento */ }
}
export function previewInfo(raw) {
  const url = previewUrl(raw)
  if (!url) return Promise.resolve(null)
  const saved = cachedPreview(url)
  if (saved) return Promise.resolve(saved)
  if (!cache.has(url)) {
    const p = fetch('/api/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
      .then(async (r) => {
        if (r.status >= 500) throw new Error('rede')
        if (!r.ok) return null
        const d = await r.json()
        const info = { url, host: d.host || hostOf(url), title: d.title || d.site || d.host || hostOf(url), description: d.description || '', image: d.image || '', icon: d.icon || '' }
        keep(url, info)
        return info
      })
      .catch(() => {
        cache.delete(url) // sem rede: tenta de novo da próxima vez
        return undefined
      })
    cache.set(url, p)
  }
  return cache.get(url)
}

const SEP = ' · '
const escMd = (s) => String(s || '').replace(/[\\[\]]/g, '\\$&').replace(/\s+/g, ' ').trim()

export function previewMarkdown({ url, title, description }) {
  const host = hostOf(url)
  const label = escMd(title) && escMd(title) !== host ? escMd(title) + SEP + host : host
  const desc = String(description || '').replace(/["\\]/g, "'").replace(/\s+/g, ' ').trim()
  return `[🔗 ${label}](${url}${desc ? ` "${desc}"` : ''})`
}

// texto do link "🔗 Título · site.com" -> título
export function previewTitle(text, url) {
  const s = String(text || '').replace(/^🔗\s*/, '').trim()
  const tail = SEP + hostOf(url)
  return s.endsWith(tail) ? s.slice(0, -tail.length) : s
}

// linhas de prévia no Markdown que a IA escreveu: o título e a descrição passam a ser os da página;
// se a página não existe, fica um link comum
const LINE = /^[ \t]*\[🔗([^\]\n]*)\]\((\S+?)(?:\s+"[^"\n]*")?\)[ \t]*$/gmu
export async function checkPreviews(md) {
  const found = [...String(md || '').matchAll(LINE)]
  if (!found.length) return md
  const infos = await Promise.all(found.map((m) => previewInfo(m[2])))
  let out = md
  found.forEach((m, i) => {
    const info = infos[i]
    const url = previewUrl(m[2])
    const title = previewTitle(m[1], m[2])
    const repl = info ? previewMarkdown(info) : info === undefined && url ? previewMarkdown({ url, title }) : `[${title || m[2]}](${m[2]})`
    out = out.replace(m[0], repl)
  })
  return out
}
