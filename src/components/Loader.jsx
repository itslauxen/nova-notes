import PinwheelIcon from './PinwheelIcon'
import { useLang } from '../context/LanguageContext'

// Fica montado até o app estar pronto e então some em fade (leaving).
// Loader inicial estilo HUD: anel girando + símbolo Nova notes.
export default function Loader({ leaving = false }) {
  const { t } = useLang()
  return (
    <div className={'loader' + (leaving ? ' leaving' : '')}>
      <div className="loader-core">
        <span className="loader-ring" />
        <PinwheelIcon className="loader-logo" size={34} />
      </div>
      <div className="loader-text">{t('common.loading')}</div>
    </div>
  )
}
