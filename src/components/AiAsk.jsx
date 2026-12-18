import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUp, Bot, Check, Mic, Plus, Sparkles, X } from 'lucide-react'
import { recordPhrases } from '../lib/recorder'
import { agentsApi } from '../lib/store'
import { BARS, meter } from '../lib/voiceMeter'
import { toast } from '../lib/toast'
import { useExit } from '../lib/useExit'
import { useLang } from '../context/LanguageContext'
import { hear, join } from './Dictation'
import Menu from './Menu'

// Campo da IA na própria linha da nota: pedir escrevendo ou falando, com ou sem um agente.
// Falando, o pedido vai sozinho quando a pessoa termina. Digitar no meio assume o texto.
export default function AiAsk({ at, voice, busy, status, onSize, onSend, onClose }) {
  const { t } = useLang()
  const navigate = useNavigate()
  const root = useRef(null), area = useRef(null), bars = useRef(null), rec = useRef(null), pick = useRef(null)
  const [text, setText] = useState('')
  const [mic, setMic] = useState('off') // off | on | wait (transcrevendo o fim)
  const [agents, setAgents] = useState(null) // null = carregando
  const [agent, setAgent] = useState(null)
  const [menu, setMenu] = useState(null) // escolha do agente: { x, y }
  const size = useRef(onSize)
  size.current = onSize
  useExit(root)

  const send = (said = text) => {
    if (said.trim() || agent) onSend({ text: said.trim(), agents: agent ? [agent] : [] })
  }
  const sendRef = useRef(send)
  sendRef.current = send

  const hush = () => { const r = rec.current; rec.current = null; r?.stop(); setMic('off') }
  const listen = async () => {
    const before = text.trim()
    let said = { text: before, dot: false }
    let queue = Promise.resolve()
    const m = meter(bars.current)
    setMic('on')
    const me = (rec.current = recordPhrases({
      silenceMs: 8000, // ainda pensando no que pedir
      endMs: 1800, // terminou de falar
      onLevel: m.draw,
      onPhrase: (blob) => {
        queue = queue.then(async () => {
          if (rec.current !== me) return
          said = join(said, await hear(blob, said.text.slice(-300)))
          if (rec.current === me) setText(said.text)
        })
      },
    }))
    try {
      await me.promise
    } catch {
      if (rec.current === me) { hush(); toast(t('voice.micAccessFail')) }
      return
    }
    if (rec.current !== me) return
    setMic('wait')
    try {
      await queue
      if (rec.current !== me) return
      hush()
      if (said.text !== before) return sendRef.current(said.text)
      toast(t('voice.notUnderstood'))
    } catch (e) {
      if (rec.current !== me) return
      hush()
      toast(e.message || t('note.transcribeFail'))
    }
    area.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    area.current.focus({ preventScroll: true })
    root.current.scrollIntoView({ block: 'nearest' })
    if (voice) listen()
    let on = true
    Promise.all([agentsApi.list(), agentsApi.listShared()]).then(([a, b]) => on && setAgents([...a, ...b])).catch(() => on && setAgents([]))
    return () => { on = false; const r = rec.current; rec.current = null; r?.stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // a nota abre espaço do tamanho exato do campo
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => root.current && size.current(root.current.offsetHeight))
    ro.observe(root.current)
    size.current(root.current.offsetHeight)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }, [text, busy, at.width])
  // deu errado: o pedido continua aqui para tentar de novo
  useEffect(() => { (busy ? root : area).current?.focus({ preventScroll: true }) }, [busy])

  const onKey = (e) => {
    if (menu) return // as teclas são do menu de agentes
    const erase = (e.key === 'Backspace' || e.key === 'Delete') && e.target === area.current && !text && !e.repeat
    if (e.key === 'Escape' || erase) { e.preventDefault(); e.stopPropagation(); onClose(true) }
    else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (mic === 'on') rec.current?.stop()
      else if (mic === 'off' && !busy) send()
    }
  }
  const onBlur = (e) => {
    if (!menu && !text.trim() && !agent && mic === 'off' && !busy && document.hasFocus() && !root.current?.contains(e.relatedTarget)) onClose(false)
  }
  const keep = (e) => e.preventDefault() // os botões não tiram o foco do texto
  const ready = text.trim() || agent
  const label = busy ? status || t('note.generating') : mic === 'on' ? t('note.listening') : mic === 'wait' ? t('note.transcribing') : ''

  return (
    <div ref={root} className={'ai-ask' + (busy ? ' busy' : '')} style={at} onKeyDown={onKey} onBlur={onBlur} tabIndex={-1} role="group" aria-label={t('slash.ai')}>
      <div className="ai-ask-row">
        <Sparkles size={17} className="ai-ask-ico" />
        {busy ? (
          <div className="ai-ask-said">{text || agent?.title || t('agents.newAgent')}</div>
        ) : (
          <textarea
            ref={area}
            rows={1}
            value={text}
            placeholder={mic === 'off' ? t('ask.placeholder') : label + '…'}
            aria-label={t('slash.ai')}
            onChange={(e) => { if (mic !== 'off') hush(); setText(e.target.value) }}
          />
        )}
        <span className="sr-only" role="status">{label}</span>
        <button
          ref={pick}
          type="button"
          className={'ai-ask-btn agent' + (agent ? ' on' : '')}
          hidden={busy}
          onMouseDown={keep}
          onClick={() => { const r = pick.current.getBoundingClientRect(); setMenu({ x: r.right, y: r.bottom + 6 }) }}
          title={t('ask.agent')}
          aria-label={agent ? `${t('ask.agent')}: ${agent.title || t('agents.newAgent')}` : t('ask.agent')}
          aria-haspopup="true"
        >
          {agent ? <><span>{agent.emoji || '🤖'}</span><span className="ask-agent-name">{agent.title || t('agents.newAgent')}</span></> : <Bot size={17} />}
        </button>
        <button
          type="button"
          className={'ai-ask-btn mic' + (mic === 'off' ? ' off' : '')}
          hidden={busy}
          disabled={mic === 'wait'}
          onMouseDown={keep}
          onClick={() => (mic === 'on' ? rec.current?.stop() : listen())}
          title={t(mic === 'on' ? 'note.stopAndGenerate' : 'voice.speak')}
          aria-label={t(mic === 'on' ? 'note.stopAndGenerate' : 'voice.speak')}
        >
          <Mic size={17} />
          <span ref={bars} className={'dictation-bars' + (mic === 'wait' ? ' busy' : '')} aria-hidden="true" dangerouslySetInnerHTML={{ __html: BARS }} />
        </button>
        {busy ? (
          <button type="button" className="ai-ask-btn" onMouseDown={keep} onClick={() => onClose(true)} title={t('common.cancel')} aria-label={t('common.cancel')}><X size={16} /></button>
        ) : (
          <button type="button" className="ai-ask-btn go" disabled={!ready || mic !== 'off'} onMouseDown={keep} onClick={() => send()} title={t('ai.generate')} aria-label={t('ai.generate')}><ArrowUp size={16} /></button>
        )}
      </div>
      {busy && <div className="ai-ask-step" aria-hidden="true">{label}…</div>}
      {menu && (
        <Menu x={menu.x} y={menu.y} align="right" morphFrom={pick} className="ask-agents" onClose={() => setMenu(null)}>
          {agents?.length === 0 && <button type="button" onClick={() => navigate('/agents')}><Plus size={15} /> {t('agents.create')}</button>}
          {agents?.length > 0 && [null, ...agents].map((a) => (
            <button key={a?.id || 'none'} type="button" aria-pressed={a?.id === agent?.id} onClick={() => { setAgent(a); setMenu(null) }}>
              <span className="ask-agent-emoji">{a ? a.emoji || '🤖' : <Bot size={15} />}</span>
              <span className="ask-agent-name">{a ? a.title || t('agents.newAgent') : t('ask.noAgent')}</span>
              {a?.id === agent?.id && <Check size={14} />}
            </button>
          ))}
        </Menu>
      )}
    </div>
  )
}
