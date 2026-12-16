import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'
import { authLinkExpired } from '../lib/supabase'
import { toast } from '../lib/toast'
import PinwheelIcon from './PinwheelIcon'
import JarvisCore from './JarvisCore'
import Starfield from './Starfield'

// a galáxia só aparece (e só roda) em tela larga; no celular fica só o starfield
const WIDE = '(min-width: 901px)'
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

const SUB = { in: 'login.signInSub', up: 'login.signUpSub', forgot: 'login.forgotSub', reset: 'login.resetSub' }
const SUBMIT = { in: 'login.signIn', up: 'login.signUp', forgot: 'login.sendLink', reset: 'login.savePassword' }

export default function Login() {
  const { signIn, signUp, recovery, requestPasswordReset, updatePassword } = useAuth()
  const wide = useWide()
  const { t } = useLang()
  const [formMode, setMode] = useState(authLinkExpired ? 'forgot' : 'in') // 'in' | 'up' | 'forgot'
  const mode = recovery ? 'reset' : formMode // 'reset': veio do link do e-mail
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(authLinkExpired ? { type: 'err', text: t('login.linkExpired') } : null)

  const goTo = (next) => { setMode(next); setMsg(null) }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'in') {
        const { error } = await signIn(email, password)
        if (error) throw error
      } else if (mode === 'forgot') {
        const { error } = await requestPasswordReset(email)
        if (error) throw error
        setMsg({ type: 'ok', text: t('login.resetSent') })
      } else if (mode === 'reset') {
        const { error } = await updatePassword(password)
        if (error) throw error
        toast(t('login.passwordChanged'), { type: 'info' })
      } else {
        const { data, error } = await signUp(email, password, name.trim())
        if (error) throw error
        if (!data.session) setMsg({ type: 'ok', text: t('login.created') })
      }
    } catch (err) {
      setMsg({ type: 'err', text: err.message || t('login.authError') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <Starfield />
      {/* o mesmo núcleo de partículas da Home, solto no fundo: arrastar gira a cena */}
      {wide && (
        <div className="auth-core" aria-hidden="true">
          <JarvisCore />
        </div>
      )}

      <div className="auth-side">
        <form className="auth-form" onSubmit={submit}>
          <div className="auth-head">
            <PinwheelIcon className="auth-logo" size={32} />
            <h1 className="auth-title glitch" data-text="Nova notes">Nova notes</h1>
            <p className="auth-sub">{t(SUB[mode])}</p>
          </div>

          {mode === 'up' && (
            <label className="auth-field">
              <span>{t('login.name')}</span>
              <input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
          )}
          {mode !== 'reset' && (
            <label className="auth-field">
              <span>{t('login.email')}</span>
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            </label>
          )}
          {mode !== 'forgot' && (
            <label className="auth-field">
              <span>{t(mode === 'reset' ? 'login.newPassword' : 'login.password')}</span>
              <input
                type="password"
                autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                aria-describedby={mode === 'in' ? undefined : 'auth-pw-hint'}
              />
              {mode !== 'in' && <small id="auth-pw-hint">{t('login.passwordHint')}</small>}
            </label>
          )}
          {mode === 'in' && (
            <button type="button" className="auth-toggle auth-forgot" onClick={() => goTo('forgot')}>
              {t('login.forgot')}
            </button>
          )}

          {msg && <div className={'auth-msg ' + (msg.type === 'err' ? 'err' : 'ok')} role={msg.type === 'err' ? 'alert' : 'status'}>{msg.text}</div>}

          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? '…' : t(SUBMIT[mode])}
          </button>

          {mode === 'forgot' && (
            <p className="auth-switch">
              <button type="button" className="auth-toggle" onClick={() => goTo('in')}>{t('login.backToSignIn')}</button>
            </p>
          )}
          {(mode === 'in' || mode === 'up') && (
            <p className="auth-switch">
              {mode === 'in' ? t('login.noAccount') : t('login.hasAccount')}{' '}
              <button type="button" className="auth-toggle" onClick={() => goTo(mode === 'in' ? 'up' : 'in')}>
                {mode === 'in' ? t('login.signUpLink') : t('login.signInLink')}
              </button>
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
