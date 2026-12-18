import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { useTheme } from '../context/ThemeContext'
import { frameArea, playFrame } from '../lib/frames'
import MatrixGlitch, { Corner } from './MatrixGlitch'
import Starfield from './Starfield'

function FrameCanvas({ id, className, zoom }) {
  const ref = useRef(null)
  const { settings: { color, mode } } = useTheme()
  useEffect(() => playFrame(ref.current, id, { color, mode, zoom }), [id, color, mode, zoom])
  return <canvas ref={ref} className={className} aria-hidden="true" />
}

// miniatura animada do seletor em Configurações
export function FramePreview({ id }) {
  return (
    <span className="frame-preview" aria-hidden="true">
      {id === 'matrix' && <Corner pos="tl" />}
      {frameArea(id) && <FrameCanvas id={id} zoom={1.7} />}
    </span>
  )
}

// Decoração de fundo escolhida em Configurações > Personalização: estrelas e
// moldura. A home já tem a galáxia, então lá a moldura não aparece.
export default function Decor() {
  const { settings: { frame, stars } } = useTheme()
  const { pathname } = useLocation()
  const area = frameArea(frame)
  return (
    <>
      {stars && <Starfield />}
      {pathname !== '/' && frame === 'matrix' && <MatrixGlitch key={pathname} />}
      {pathname !== '/' && area && <FrameCanvas key={frame} id={frame} className={`frame frame-${area}`} />}
    </>
  )
}
