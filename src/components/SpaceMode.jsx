import { useEffect, useRef, useState } from 'react'
import { Mic, Sparkles } from 'lucide-react'
import { useLang } from '../context/LanguageContext'
import { spaceMode, setSpaceMode } from '../lib/spaceMode'

const MODES = [['dictate', Mic], ['ai', Sparkles]]

// Interruptor do topo da nota: o que segurar espaço faz (lib/spaceMode). Com o mouse em cima,
// o fundo dele cresce e explica o modo ativo; qualquer clique troca, sem tirar o mouse do lugar.
// No toque não há espaço para segurar: tocar no lado já escolhido grava.
export default function SpaceMode({ dictating, disabled, onTalk }) {
  const { t } = useLang()
  const [mode, setMode] = useState(spaceMode)
  const [peek, setPeek] = useState(false) // no toque a explicação abre por um instante ao trocar
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const click = (m) => {
    const touch = window.matchMedia('(pointer: coarse)').matches
    clearTimeout(timer.current)
    setPeek(false)
    if (dictating || (touch && m === mode)) return onTalk()
    const next = m === mode ? (m === 'ai' ? 'dictate' : 'ai') : m
    setMode(next)
    setSpaceMode(next)
    if (touch) {
      setPeek(true)
      timer.current = setTimeout(() => setPeek(false), 2600)
    }
  }

  const name = dictating ? 'note.dictateStop' : `spaceMode.${mode}`
  return (
    <div className={'space-mode ' + mode + (peek ? ' peek' : '')} role="group" aria-label={t('spaceMode.label')}>
      <div className="space-pop">
        <div className="space-head">
          <b key={name}>{t(name)}</b>
          <div className="space-seg">
            {MODES.map(([m, Icon]) => (
              <button
                key={m}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => click(m)}
                disabled={disabled}
                aria-pressed={mode === m}
                aria-label={dictating ? t('note.dictateStop') : t(`spaceMode.${m}`)}
              >
                {dictating && mode === m ? <span className="voice-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span> : <Icon size={16} />}
              </button>
            ))}
          </div>
        </div>
        <div className="space-tip">
          <p key={mode}>
            {peek ? t('spaceMode.tap') : <>{t('spaceMode.hold')} <kbd>{t('note.space')}</kbd> {t('spaceMode.inNote')}</>} {t(`spaceMode.${mode}Tip`)}
          </p>
        </div>
      </div>
    </div>
  )
}
