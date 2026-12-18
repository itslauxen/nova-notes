// O que segurar espaço na nota faz: 'dictate' escreve o que foi falado; 'ai' manda
// o que foi falado para a IA, que troca pelo resultado.
const KEY = 'nova-space-mode'
export const spaceMode = () => {
  try { return localStorage.getItem(KEY) === 'ai' ? 'ai' : 'dictate' } catch { return 'dictate' }
}
export const setSpaceMode = (m) => {
  try { localStorage.setItem(KEY, m) } catch {}
}
