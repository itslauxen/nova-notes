import claude from '../assets/providers/claude.svg?raw'
import openai from '../assets/providers/openai.svg?raw'
import groq from '../assets/providers/groq.svg?raw'
import cerebras from '../assets/providers/cerebras.svg?raw'
import gemini from '../assets/providers/gemini.svg?raw'

// Logos dos provedores de IA (LobeHub Icons, MIT). Os SVGs são arquivos locais revisados (só formas),
// inseridos inline para os monocromáticos (OpenAI, Groq) herdarem a cor do texto via currentColor.
const LOGOS = { claude, openai, groq, cerebras, gemini }

export default function ProviderLogo({ id, size = 16 }) {
  if (!LOGOS[id]) return null
  return (
    <span
      className="provider-logo"
      style={{ fontSize: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: LOGOS[id] }}
    />
  )
}
