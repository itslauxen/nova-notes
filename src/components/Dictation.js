import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { recordPhrases } from '../lib/recorder'
import { transcribe } from '../lib/ai'
import { toast } from '../lib/toast'
import { translate } from '../lib/i18n'
import { BARS, meter } from '../lib/voiceMeter'
import { spaceMode } from '../lib/spaceMode'

// Ditado: segurar ESPAÇO grava e o texto vai aparecendo na nota; soltar termina.
// A cada pausa a frase é transcrita uma única vez e entra no fim: o que já foi escrito não muda.
// No modo IA (interruptor da nota) o que foi falado vira pedido: avisa a nota com nova:spoken.
// Também pelo interruptor da nota, no toque (evento nova:dictate), parando sozinho no silêncio.
const HOLD_MS = 350 // segurar por menos que isto é um espaço comum
const WORD_MS = 42

const key = new PluginKey('dictation') // null | { from, to, fresh }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (k) => {
  let lang = 'pt'
  try { lang = localStorage.getItem('nova-lang') || 'pt' } catch {}
  return translate(lang, k)
}
const common = (a, b) => {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return i
}

// o Whisper inventa estas frases quando o áudio é quase só ruído
const GHOST = /amara\.org|^(legendas? (pela|por)\b.*|obrigad[oa] por assistir|thanks for watching)[.!]?$/i
// palavras que continuam a frase: a pausa antes delas não era um ponto final
const JOIN = /^(e|ou|mas|que|de|do|da|dos|das|em|no|na|nos|nas|com|sem|por|pra|para|pro|porque|pois|se|quando|onde|como|até|and|or|but|that|of|in|on|with|without|for|to|because|if|when|where|as|until)\b/i

// emenda a frase nova no que já está escrito, sem mexer no que veio antes. O ponto final
// fica guardado (dot) até saber se a próxima frase continua a anterior.
export function join({ text, dot }, phrase) {
  let p = phrase.replace(/\s+/g, ' ').trim().replace(/(\.{2,}|…)$/, '')
  if (!p || GHOST.test(p)) return { text, dot }
  const ends = p.endsWith('.')
  if (ends) p = p.slice(0, -1)
  if (!text) return { text: p, dot: ends }
  const open = !/[?!:]$/.test(text)
  const goes = open && (JOIN.test(p) || /^\p{Ll}/u.test(p))
  if (goes && JOIN.test(p)) p = p[0].toLowerCase() + p.slice(1)
  return { text: text + (dot && !goes ? '. ' : ' ') + p, dot: ends }
}

// limite por minuto se resolve esperando; limite da hora ou do dia, não
export async function hear(blob, context) {
  for (let n = 0; ; n++) {
    try {
      return await transcribe(blob, context)
    } catch (e) {
      const wait = e.wait || 4000 * (n + 1)
      if (e.status !== 429 || n > 2 || wait > 25000) throw e
      await sleep(wait + 300)
    }
  }
}

function controller(view) {
  let s = null // ditado em andamento
  let armed = null // espaço apertado, esperando para saber se é ditado

  const bars = document.createElement('span')
  bars.contentEditable = 'false'
  bars.innerHTML = BARS
  const voice = meter(bars)

  const range = () => key.getState(view.state)
  const tell = (on) => window.dispatchEvent(new CustomEvent('nova:dictating', { detail: on }))
  const write = (text) => {
    const r = range()
    if (!r) return
    const now = view.state.doc.textBetween(r.from, r.to)
    const cut = common(now, text)
    const at = r.from + cut
    const tail = text.slice(cut)
    const tr = view.state.tr
    if (tail) tr.insertText(tail, at, r.to)
    else if (at < r.to) tr.delete(at, r.to)
    view.dispatch(tr.setMeta(key, { from: r.from, to: at + tail.length, fresh: at }).setMeta('addToHistory', false))
  }

  // escreve palavra por palavra até alcançar o alvo
  const type = async (me) => {
    while (s === me) {
      const r = range()
      const now = r ? view.state.doc.textBetween(r.from, r.to) : me.target
      if (now !== me.target) {
        const cut = common(now, me.target)
        write(me.target.slice(0, cut) + (me.target.slice(cut).match(/^\s*\S+/)?.[0] ?? ''))
      } else if (me.final) return
      await sleep(WORD_MS)
    }
  }

  const finish = (text, ai) => {
    const r = range()
    s = null
    tell(false)
    if (!r) return
    // sai o rascunho (fora do histórico) e entra o texto final: um único desfazer
    view.dispatch(view.state.tr.delete(r.from, r.to).setMeta('addToHistory', false))
    const tr = view.state.tr.setMeta(key, null)
    if (text) tr.insertText(text, r.from)
    view.dispatch(tr)
    const said = text.trim()
    if (said && ai) window.dispatchEvent(new CustomEvent('nova:spoken', { detail: { from: r.from + text.length - text.trimStart().length, to: r.from + text.trimEnd().length, text: said } }))
  }

  const start = async (hold, ai) => {
    if (s || !view.editable || view.dom.closest('.generating')) return
    if (!view.state.selection.$from.parent.inlineContent) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.selection.$from)))
    const pos = view.state.selection.from
    const before = view.state.doc.resolve(pos).parentOffset ? view.state.doc.textBetween(pos - 1, pos) : ''
    const lead = before && !/\s/.test(before) ? ' ' : ''
    const me = (s = { hold, ai, target: '', final: false, rec: null })
    const around = view.state.doc.textBetween(Math.max(0, pos - 300), pos, ' ')
    let said = { text: '', dot: false }
    let queue = Promise.resolve()
    let failed = false
    bars.className = 'dictation-bars'
    voice.reset()
    tell(true)
    view.dispatch(view.state.tr.setMeta(key, { from: pos, to: pos, fresh: pos }))
    // uma de cada vez, na ordem em que foram faladas
    const onPhrase = (blob) => {
      queue = queue.then(async () => {
        if (s !== me || failed) return
        try {
          said = join(said, await hear(blob, (around + ' ' + said.text).trim().slice(-300)))
          if (said.text) me.target = lead + said.text
        } catch (e) {
          me.ai = false // pedido pela metade não vai para a IA
          failed = true // fica o que já tinha sido escrito
          toast(e.message || say('note.transcribeFail'))
          me.rec.stop()
        }
      })
    }
    me.rec = recordPhrases({ silenceMs: hold ? Infinity : 5000, onLevel: voice.draw, onPhrase })
    type(me)
    try {
      await me.rec.promise
    } catch {
      if (s === me) finish('')
      toast(say('voice.micAccessFail'))
      return
    }
    if (s !== me) return
    bars.classList.add('busy')
    await queue
    if (s !== me) return
    if (said.dot) me.target += '.'
    me.final = true
    await type(me)
    if (s === me) finish(me.target, me.ai)
  }

  const cancel = () => {
    const me = s
    if (!me) return
    finish('')
    me.rec?.stop()
  }
  const disarm = () => { clearTimeout(armed?.timer); armed = null }
  const release = () => { disarm(); if (s?.hold) s.rec?.stop() }

  const onKeyDown = (e) => {
    if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing) {
      disarm()
      if (e.key === 'Escape' && s) { cancel(); return true }
      return false
    }
    if (e.repeat) return !!(armed || s) // segurando: não enche a nota de espaços
    const { selection } = view.state
    if (s || !view.editable || !selection.empty || selection.$from.parent.type.spec.code) return false
    const pos = selection.from
    armed = {
      timer: setTimeout(() => {
        armed = null
        // tira o espaço que a própria tecla digitou (se ele ainda está ali)
        const now = view.state.selection
        if (now.empty && now.from === pos + 1 && /\s/.test(view.state.doc.textBetween(pos, pos + 1))) view.dispatch(view.state.tr.delete(pos, pos + 1))
        start(true, spaceMode() === 'ai')
      }, HOLD_MS),
    }
    return false
  }
  const onKeyUp = (e) => { if (e.code === 'Space') release() }
  const onMenu = (e) => (s ? s.rec?.stop() : start(false, e.detail?.ai))
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', release)
  window.addEventListener('nova:dictate', onMenu)
  bars.addEventListener('mousedown', (e) => { e.preventDefault(); s?.rec?.stop() })

  return {
    bars,
    onKeyDown,
    destroy() {
      disarm()
      const me = s
      s = null
      if (me) tell(false)
      me?.rec?.stop()
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      window.removeEventListener('nova:dictate', onMenu)
    },
  }
}

export const Dictation = Extension.create({
  name: 'dictation',
  priority: 1100,
  addProseMirrorPlugins() {
    let ctl = null
    return [
      new Plugin({
        key,
        state: {
          init: () => null,
          apply(tr, v) {
            const meta = tr.getMeta(key)
            if (meta !== undefined) return meta
            if (!v || !tr.docChanged) return v
            // o que a pessoa digitar em volta fica fora do trecho ditado
            const from = tr.mapping.map(v.from, 1)
            const to = Math.max(from, tr.mapping.map(v.to, -1))
            return { from, to, fresh: Math.min(to, Math.max(from, tr.mapping.map(v.fresh))) }
          },
        },
        view(view) {
          ctl = controller(view)
          return { destroy: () => ctl.destroy() }
        },
        props: {
          handleKeyDown: (_view, e) => ctl?.onKeyDown(e) || false,
          decorations(state) {
            const v = key.getState(state)
            if (!v || !ctl) return null
            const all = [Decoration.widget(v.to, ctl.bars, { side: 1, key: 'dictation', ignoreSelection: true })]
            if (v.fresh > v.from) all.push(Decoration.inline(v.from, v.fresh, { class: 'dictating' }))
            if (v.to > v.fresh) all.push(Decoration.inline(v.fresh, v.to, { class: 'dictating dict-new' }))
            return DecorationSet.create(state.doc, all)
          },
        },
      }),
    ]
  },
})
