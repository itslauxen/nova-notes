// Função serverless (Vercel) — lê título, descrição e imagem de uma página para o cartão de link.
// O navegador não consegue ler outro site direto (CORS). Nada é guardado.
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

const MAX_BYTES = 400 * 1024
const TIMEOUT = 7000
const HOPS = 4

// endereços que não são da internet pública: a função não pode servir para alcançar rede interna
export function isPrivate(ip) {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19))
  }
  const s = ip.toLowerCase()
  return s === '::' || s === '::1' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe8') || s.startsWith('fe9') || s.startsWith('fea') || s.startsWith('feb') || s.startsWith('ff') || s.startsWith('64:ff9b')
}

// só http(s), porta padrão, sem usuário/senha; devolve a URL limpa ou null
export function pageUrl(raw) {
  try {
    const u = new URL(String(raw).trim())
    if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password || !u.hostname.includes('.')) return null
    u.hash = ''
    return u
  } catch {
    return null
  }
}

async function publicHost(u) {
  const host = u.hostname.replace(/^\[|\]$/g, '')
  const ips = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  return ips.length > 0 && ips.every((i) => !isPrivate(i.address))
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s) => String(s || '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&(\w+);/g, (all, n) => ENT[n] ?? all)
  .replace(/\s+/g, ' ').trim()

// <meta property|name="…" content="…">, com os atributos em qualquer ordem
function metas(html) {
  const out = {}
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = /\b(?:property|name)\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase()
    const val = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    if (key && val && !(key in out)) out[key] = decode(val[1] ?? val[2] ?? val[3])
  }
  return out
}

export function readPage(html, base) {
  const head = html.slice(0, MAX_BYTES)
  const m = metas(head)
  const abs = (v) => { if (!v) return ''; try { const u = new URL(v, base); return /^https?:$/.test(u.protocol) ? u.href : '' } catch { return '' } }
  let icon = ''
  for (const tag of head.match(/<link\b[^>]*>/gi) || []) {
    if (!/\brel\s*=\s*["']?[^"'>]*\bicon\b/i.test(tag)) continue
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    if (href) { icon = abs(decode(href[1] ?? href[2] ?? href[3])); break }
  }
  return {
    title: (m['og:title'] || m['twitter:title'] || decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1])).slice(0, 300),
    description: (m['og:description'] || m['twitter:description'] || m.description || '').slice(0, 400),
    image: abs(m['og:image'] || m['og:image:url'] || m['twitter:image'] || m['twitter:image:src'] || ''),
    icon: icon || abs('/favicon.ico'),
    site: (m['og:site_name'] || '').slice(0, 80),
  }
}

async function fetchPage(start) {
  let u = start
  for (let hop = 0; hop < HOPS; hop++) {
    if (!(await publicHost(u))) return { status: 400 }
    const r = await fetch(u, {
      redirect: 'manual', // cada salto é conferido de novo
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)', accept: 'text/html,application/xhtml+xml', 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8' },
    })
    if (r.status >= 300 && r.status < 400) {
      const next = pageUrl(new URL(r.headers.get('location') || '', u).href)
      await r.body?.cancel()
      if (!next) return { status: 400 }
      u = next
      continue
    }
    if (!r.ok) { await r.body?.cancel(); return { status: 404 } }
    const type = r.headers.get('content-type') || ''
    if (!/html/i.test(type)) { await r.body?.cancel(); return { status: 200, url: u, html: '' } }
    // só o começo da página: as metatags ficam no <head>
    const chunks = []
    let size = 0
    for await (const part of r.body) {
      chunks.push(part)
      size += part.length
      if (size >= MAX_BYTES) break
    }
    const charset = /charset=([\w-]+)/i.exec(type)?.[1] || 'utf-8'
    let html
    try { html = new TextDecoder(charset).decode(Buffer.concat(chunks)) } catch { html = Buffer.concat(chunks).toString('utf8') }
    return { status: 200, url: u, html }
  }
  return { status: 400 }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' })
  const u = pageUrl(req.body?.url)
  if (!u) return res.status(400).json({ error: 'Link inválido.' })
  try {
    const page = await fetchPage(u)
    if (page.status !== 200) return res.status(page.status).json({ error: 'Não deu para ler a página.' })
    const info = readPage(page.html, page.url)
    res.setHeader('cache-control', 'public, s-maxage=86400, stale-while-revalidate=604800')
    return res.status(200).json({ url: u.href, host: page.url.hostname.replace(/^www\./, ''), ...info })
  } catch (e) {
    if (e.code === 'ENOTFOUND' || e.cause?.code === 'ENOTFOUND') return res.status(404).json({ error: 'Esse site não existe.' })
    return res.status(502).json({ error: e.name === 'TimeoutError' ? 'A página demorou demais.' : 'Não deu para ler a página.' })
  }
}
