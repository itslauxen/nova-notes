import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronsUpDown, LogOut, Settings } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'
import { useTheme } from '../context/ThemeContext'
import { PRESET_COLORS } from '../theme/palette'
import Menu from './Menu'

// Perfil no rodapé da sidebar: ajustes rápidos, configurações e sair.
export default function UserMenu({ onNavigate }) {
  const { user, signOut } = useAuth()
  const { t, lang, setLang, langs } = useLang()
  const { settings, setColor } = useTheme()
  const navigate = useNavigate()
  const btn = useRef(null)
  const [at, setAt] = useState(null) // { x, y }

  if (!user) return null // modo local: não há conta
  const name = user.user_metadata?.name || user.email.split('@')[0]
  const isColor = (c) => settings.color.toLowerCase() === c.toLowerCase()

  const face = (
    <>
      <span className="user-avatar">{name.charAt(0).toUpperCase()}</span>
      <span className="user-id">
        <span className="user-name">{name}</span>
        <span className="user-email">{user.email}</span>
      </span>
      <ChevronsUpDown size={15} className="user-caret" />
    </>
  )

  const open = () => {
    const r = btn.current.getBoundingClientRect()
    setAt({ x: r.left, y: r.bottom }) // por cima do botão: é ele que vira o menu
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={'user-btn' + (at ? ' open' : '')}
        onClick={open}
        aria-haspopup="true"
        aria-expanded={!!at}
        aria-label={t('account.menu')}
      >
        {face}
      </button>

      {at && (
        <Menu x={at.x} y={at.y} up morphFrom={btn} className="user-menu" onClose={() => setAt(null)}>
          <div className="user-menu-row">
            <span>{t('settings.themeColor')}</span>
            <div className="user-swatches">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={'user-swatch' + (isColor(c.value) ? ' active' : '')}
                  style={{ '--c': c.value }}
                  aria-label={c.label}
                  aria-pressed={isColor(c.value)}
                  title={c.label}
                  onClick={() => setColor(c.value)}
                />
              ))}
            </div>
          </div>
          <div className="user-menu-row inline">
            <span>{t('settings.language')}</span>
            <div className="user-langs">
              {langs.map((l) => (
                <button key={l.id} type="button" className={lang === l.id ? 'active' : ''} aria-pressed={lang === l.id} title={l.label} onClick={() => setLang(l.id)}>
                  {l.id.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="block-menu-sep" />
          <button type="button" onClick={() => { setAt(null); navigate('/settings'); onNavigate?.() }}>
            <Settings size={14} /> {t('settings.title')}
          </button>
          <button type="button" className="danger" onClick={() => { setAt(null); signOut() }}>
            <LogOut size={14} /> {t('settings.signOut')}
          </button>
          <div className="block-menu-sep" />
          {/* mesmo lugar do botão que abriu: clicar de novo, sem mover o mouse, fecha */}
          <button type="button" className="user-btn" data-morph-keep aria-expanded="true" aria-label={t('account.menu')} onClick={() => setAt(null)}>
            {face}
          </button>
        </Menu>
      )}
    </>
  )
}
