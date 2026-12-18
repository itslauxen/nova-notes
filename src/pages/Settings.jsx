import { useState, useEffect } from 'react'
import { useTheme } from '../context/ThemeContext'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'
import { FONTS, PRESET_COLORS } from '../theme/palette'
import {
  getGeminiKey, setGeminiKey, getGroqKey, setGroqKey,
  getCerebrasKey, setCerebrasKey, getProvider, setProvider,
  getClaudeKey, setClaudeKey, getClaudeModel, setClaudeModel, CLAUDE_MODELS,
  getOpenAIKey, setOpenAIKey, getOpenAIModel, setOpenAIModel, OPENAI_MODELS,
} from '../lib/ai'
import { LogOut, Check, Bell, BellOff, Pipette } from 'lucide-react'
import { FRAME_IDS } from '../lib/frames'
import { pushStatus, enablePush, disablePush } from '../lib/push'
import PageHeader from '../components/PageHeader'
import { FramePreview } from '../components/Decor'
import CalendarConnect from '../components/CalendarConnect'
import ProviderLogo from '../components/ProviderLogo'
import { toast } from '../lib/toast'

const PROVIDERS = [
  { id: 'claude', label: 'Claude' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'groq', label: 'Groq' },
  { id: 'cerebras', label: 'Cerebras' },
  { id: 'gemini', label: 'Gemini' },
]

// seção: título + descrição à esquerda, controles à direita (empilha no celular)
function Section({ title, desc, children }) {
  return (
    <section className="settings-section">
      <div className="settings-label">
        <h2>{title}</h2>
        {desc && <p>{desc}</p>}
      </div>
      <div className="settings-controls">{children}</div>
    </section>
  )
}

// Ativa/desativa push neste dispositivo (lembretes de nota + hábitos)
function PushSettings() {
  const { t } = useLang()
  const [status, setStatus] = useState('off')
  const [busy, setBusy] = useState(false)
  const refresh = () => pushStatus().then(setStatus).catch(() => {})
  useEffect(() => { refresh() }, [])

  const enable = async () => {
    setBusy(true)
    try { await enablePush(); await refresh() }
    catch (e) { toast(e.message || t('settings.pushFail')) }
    finally { setBusy(false) }
  }
  const disable = async () => {
    setBusy(true)
    try { await disablePush(); await refresh() } catch {}
    finally { setBusy(false) }
  }

  return (
    <Section title={t('settings.notifications')} desc={t('settings.notifHint')}>
      {status === 'unsupported' && <div className="settings-note">{t('settings.pushUnsupported')}</div>}
      {status === 'need-install' && <div className="push-warn">{t('settings.pushNeedInstall')}</div>}
      {status === 'denied' && <div className="push-warn">{t('settings.pushDenied')}</div>}
      {(status === 'off' || status === 'enabled') && (
        <div className="chip-row" style={{ alignItems: 'center' }}>
          {status === 'enabled' ? (
            <>
              <span className="push-ok"><Check size={13} /> {t('settings.pushEnabledOn')}</span>
              <button className="chip" onClick={disable} disabled={busy}>
                <BellOff size={14} style={{ verticalAlign: 'middle' }} /> {t('settings.disable')}
              </button>
            </>
          ) : (
            <button className="btn-primary" onClick={enable} disabled={busy}>
              <Bell size={14} style={{ verticalAlign: 'middle' }} /> {busy ? t('settings.enabling') : t('settings.enableNotifications')}
            </button>
          )}
        </div>
      )}
    </Section>
  )
}

export default function Settings() {
  const { settings, setColor, setFont, setFrame, setStars } = useTheme()
  const [tab, setTab] = useState('general') // general | personal
  const { t, lang, setLang, langs } = useLang()
  const {
    user, signOut, updateName,
    updateGeminiKey, updateGroqKey, updateCerebrasKey, updateAiProvider,
    updateClaudeKey, updateClaudeModel, updateOpenAIKey, updateOpenAIModel,
  } = useAuth()
  const [name, setName] = useState(user?.user_metadata?.name || '')
  const [nameStatus, setNameStatus] = useState('idle') // idle | saving | saved
  const [provider, setProviderState] = useState(getProvider())
  const [gemKey, setGemKey] = useState(getGeminiKey())
  const [gemStatus, setGemStatus] = useState('idle')
  const [groqKey, setGroqKeyState] = useState(getGroqKey())
  const [groqStatus, setGroqStatus] = useState('idle')
  const [cereKey, setCereKey] = useState(getCerebrasKey())
  const [cereStatus, setCereStatus] = useState('idle')
  const [claudeKey, setClaudeKeyState] = useState(getClaudeKey())
  const [claudeStatus, setClaudeStatus] = useState('idle')
  const [claudeModel, setClaudeModelState] = useState(getClaudeModel())
  const [openaiKey, setOpenaiKeyState] = useState(getOpenAIKey())
  const [openaiStatus, setOpenaiStatus] = useState('idle')
  const [openaiModel, setOpenaiModelState] = useState(getOpenAIModel())

  const chooseProvider = async (p) => {
    setProviderState(p)
    setProvider(p)
    if (user) await updateAiProvider(p)
  }

  const saveGemKey = async () => {
    const k = gemKey.trim()
    setGeminiKey(k) // cache local (runtime)
    if (user) await updateGeminiKey(k) // salva na conta (Supabase)
    setGemStatus('saved')
    setTimeout(() => setGemStatus('idle'), 1500)
  }

  const saveGroqKey = async () => {
    const k = groqKey.trim()
    setGroqKey(k)
    if (user) await updateGroqKey(k)
    setGroqStatus('saved')
    setTimeout(() => setGroqStatus('idle'), 1500)
  }

  const saveCereKey = async () => {
    const k = cereKey.trim()
    setCerebrasKey(k)
    if (user) await updateCerebrasKey(k)
    setCereStatus('saved')
    setTimeout(() => setCereStatus('idle'), 1500)
  }

  const saveClaudeKey = async () => {
    const k = claudeKey.trim()
    setClaudeKey(k)
    if (user) await updateClaudeKey(k)
    setClaudeStatus('saved')
    setTimeout(() => setClaudeStatus('idle'), 1500)
  }

  const saveOpenaiKey = async () => {
    const k = openaiKey.trim()
    setOpenAIKey(k)
    if (user) await updateOpenAIKey(k)
    setOpenaiStatus('saved')
    setTimeout(() => setOpenaiStatus('idle'), 1500)
  }

  const chooseOpenaiModel = async (m) => {
    setOpenaiModelState(m)
    setOpenAIModel(m)
    if (user) await updateOpenAIModel(m)
  }

  const chooseClaudeModel = async (m) => {
    setClaudeModelState(m)
    setClaudeModel(m)
    if (user) await updateClaudeModel(m)
  }

  const saveName = async () => {
    if (!name.trim() || name.trim() === (user?.user_metadata?.name || '')) return
    setNameStatus('saving')
    await updateName(name.trim())
    setNameStatus('saved')
    setTimeout(() => setNameStatus('idle'), 1500)
  }

  // com login a chave vai pro user_metadata da conta; sem login fica só no navegador
  const savedWhere = user ? t('settings.savedAccount') : t('settings.savedLocal')
  const keys = { claude: claudeKey, openai: openaiKey, groq: groqKey, cerebras: cereKey, gemini: gemKey }
  const customColor = !PRESET_COLORS.some((c) => c.value.toLowerCase() === settings.color.toLowerCase())

  const keyRow = (label, hint, href, linkText, placeholder, value, onChange, onSave, status) => (
    <div className="settings-row">
      <label>{label}</label>
      <span className="hint">
        {hint}
        <a href={href} target="_blank" rel="noopener">{linkText}</a>{savedWhere}
      </span>
      <div className="settings-inline">
        <input
          className="field"
          type="password"
          placeholder={placeholder}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onSave()}
        />
        <button className="btn-primary" onClick={onSave}>
          {status === 'saved' ? <Check size={15} /> : t('common.save')}
        </button>
      </div>
    </div>
  )

  return (
    <div className="panel settings">
      <PageHeader title={t('settings.title')} sub={user && <>{t('settings.connectedAs')} <strong>{user.email}</strong></>}>
        {user && (
          <button className="btn-ghost" onClick={() => signOut()}>
            <LogOut size={14} /> {t('settings.signOut')}
          </button>
        )}
      </PageHeader>

      <div className="chip-row settings-tabs" role="tablist" aria-label={t('settings.tabs')}>
        {[['general', t('settings.tabGeneral')], ['personal', t('settings.tabPersonal')]].map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            aria-controls="settings-panel"
            className={'chip' + (tab === id ? ' active' : '')}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div id="settings-panel" role="tabpanel">
        {tab === 'personal' && (
          <>
            <Section title={t('settings.appearance')} desc={t('settings.appearanceHint')}>
              <div className="settings-row">
                <label>{t('settings.themeColor')}</label>
                <div className="swatches">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c.value}
                      className={'swatch' + (settings.color.toLowerCase() === c.value.toLowerCase() ? ' active' : '')}
                      style={{ background: c.value }}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={settings.color.toLowerCase() === c.value.toLowerCase()}
                      onClick={() => setColor(c.value)}
                    />
                  ))}
                  {/* cor livre: mostra a cor atual quando ela não é um preset */}
                  <label
                    className={'swatch swatch-custom' + (customColor ? ' active' : '')}
                    title={t('settings.customColor')}
                    style={customColor ? { background: settings.color } : undefined}
                  >
                    {!customColor && <Pipette size={16} />}
                    <input
                      type="color"
                      aria-label={t('settings.customColor')}
                      value={settings.color}
                      onChange={(e) => setColor(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="settings-row">
                <label>{t('settings.typography')}</label>
                <div className="chip-row">
                  {FONTS.map((f) => (
                    <button
                      key={f.id}
                      className={'chip' + (settings.font === f.id ? ' active' : '')}
                      style={{ fontFamily: f.stack }}
                      onClick={() => setFont(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

            </Section>

            <Section title={t('settings.frame')} desc={t('settings.frameHint')}>
              <div className="frame-grid">
                {FRAME_IDS.map((id) => (
                  <button
                    key={id}
                    className={'frame-option' + (settings.frame === id ? ' active' : '')}
                    aria-pressed={settings.frame === id}
                    onClick={() => setFrame(id)}
                  >
                    <FramePreview id={id} />
                    {t(`frame.${id}`)}
                  </button>
                ))}
              </div>
            </Section>

            <Section title={t('settings.stars')}>
              <div className="chip-row">
                {[true, false].map((on) => (
                  <button
                    key={String(on)}
                    className={'chip' + (settings.stars === on ? ' active' : '')}
                    aria-pressed={settings.stars === on}
                    onClick={() => setStars(on)}
                  >
                    {on ? t('settings.show') : t('settings.hide')}
                  </button>
                ))}
              </div>
            </Section>
          </>
        )}

        {tab === 'general' && (
          <>
            {user && (
              <Section title={t('settings.account')}>
                <div className="settings-row">
                  <label htmlFor="settings-name">{t('settings.yourName')}</label>
                  <div className="settings-inline">
                    <input
                      id="settings-name"
                      className="field"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onBlur={saveName}
                      onKeyDown={(e) => e.key === 'Enter' && saveName()}
                    />
                    <button className="btn-primary" onClick={saveName} disabled={nameStatus === 'saving'}>
                      {nameStatus === 'saved' ? <Check size={15} /> : t('common.save')}
                    </button>
                  </div>
                </div>
              </Section>
            )}

            <Section title={t('settings.language')}>
              <div className="chip-row">
                {langs.map((l) => (
                  <button
                    key={l.id}
                    className={'chip' + (lang === l.id ? ' active' : '')}
                    onClick={() => setLang(l.id)}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </Section>

            <PushSettings />
            <Section title={t('calendar.google')} desc={t('calendar.hint')}><CalendarConnect /></Section>

            <Section title={t('settings.aiModel')} desc={t('settings.aiModelHint')}>
              {/* o modelo escolhido é também a aba: só os campos dele aparecem */}
              <div className="chip-row" role="tablist" aria-label={t('settings.aiModel')}>
                {PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    role="tab"
                    aria-selected={provider === p.id}
                    aria-controls="ai-provider-panel"
                    className={'chip' + (provider === p.id ? ' active' : '')}
                    onClick={() => chooseProvider(p.id)}
                  >
                    <ProviderLogo id={p.id} />
                    {p.label}
                    {keys[p.id]?.trim() && <span className="key-dot" role="img" aria-label={t('settings.keySet')} title={t('settings.keySet')} />}
                  </button>
                ))}
              </div>

              {claudeKey.trim() && <p className="hint ai-claude-note">{t('settings.claudeAgentHint')}</p>}

              <div key={provider} id="ai-provider-panel" role="tabpanel" className="ai-provider-panel fade-in">
                {provider === 'claude' && (
                  <>
                    {keyRow(t('settings.claudeKey'), t('settings.claudeHint'), 'https://platform.claude.com', 'platform.claude.com', 'sk-ant-…', claudeKey, setClaudeKeyState, saveClaudeKey, claudeStatus)}
                    <div className="settings-row">
                      <label htmlFor="settings-claude-model">{t('settings.claudeModel')}</label>
                      <span className="hint">{t('settings.claudeModelHint')}</span>
                      <select
                        id="settings-claude-model"
                        className="field settings-select"
                        value={claudeModel}
                        onChange={(e) => chooseClaudeModel(e.target.value)}
                      >
                        {CLAUDE_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
                {provider === 'openai' && (
                  <>
                    {keyRow(t('settings.openaiKey'), t('settings.openaiHint'), 'https://platform.openai.com/api-keys', 'platform.openai.com/api-keys', 'sk-…', openaiKey, setOpenaiKeyState, saveOpenaiKey, openaiStatus)}
                    <div className="settings-row">
                      <label htmlFor="settings-openai-model">{t('settings.openaiModel')}</label>
                      <span className="hint">{t('settings.openaiModelHint')}</span>
                      <select
                        id="settings-openai-model"
                        className="field settings-select"
                        value={openaiModel}
                        onChange={(e) => chooseOpenaiModel(e.target.value)}
                      >
                        {OPENAI_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>{m.label}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
                {provider === 'groq' && keyRow(t('settings.groqKey'), t('settings.groqHint'), 'https://console.groq.com/keys', 'console.groq.com/keys', 'gsk_…', groqKey, setGroqKeyState, saveGroqKey, groqStatus)}
                {provider === 'cerebras' && keyRow(t('settings.cerebrasKey'), t('settings.cerebrasHint'), 'https://cloud.cerebras.ai', 'cloud.cerebras.ai', 'csk-…', cereKey, setCereKey, saveCereKey, cereStatus)}
                {provider === 'gemini' && keyRow(t('settings.geminiKey'), t('settings.geminiHint'), 'https://aistudio.google.com/apikey', 'aistudio.google.com/apikey', 'AIza…', gemKey, setGemKey, saveGemKey, gemStatus)}
              </div>
            </Section>
          </>
        )}
      </div>
    </div>
  )
}
