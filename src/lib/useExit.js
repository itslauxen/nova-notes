import { useLayoutEffect, useRef } from 'react'

const EXIT_MS = 180 // um pouco acima da saída mais longa do motion.css

// Anima a SAÍDA de popups sem o pai precisar segurar a desmontagem: quando o
// elemento sai do DOM, uma cópia inerte fica no lugar com a classe .leaving
// (animações em styles/motion.css) e some em seguida. leave(cópia) pode assumir a
// animação: devolve quanto ela dura, ou 0 para ficar com a padrão.
export function useExit(ref, leave) {
  const custom = useRef(leave)
  custom.current = leave
  useLayoutEffect(() => {
    const el = ref.current
    return () => {
      const parent = el?.parentNode
      if (!parent || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const ghost = el.cloneNode(true)
      // cloneNode não copia o que foi digitado nem a rolagem
      const from = [el, ...el.querySelectorAll('*')]
      const to = [ghost, ...ghost.querySelectorAll('*')]
      const scrolled = []
      from.forEach((n, i) => {
        if (n.matches('input, textarea, select')) {
          to[i].value = n.value
          to[i].removeAttribute('name')
        }
        to[i].removeAttribute('autofocus')
        if (n.scrollTop) scrolled.push([to[i], n.scrollTop])
      })
      queueMicrotask(() => {
        // StrictMode simula a desmontagem: se o original continua lá, não saiu de verdade
        if (el.isConnected || !parent.isConnected) return
        ghost.inert = true
        ghost.setAttribute('aria-hidden', 'true')
        parent.appendChild(ghost)
        scrolled.forEach(([n, top]) => { n.scrollTop = top })
        const ms = custom.current?.(ghost) || 0
        if (!ms) ghost.classList.add('leaving')
        setTimeout(() => ghost.remove(), ms || EXIT_MS)
      })
    }
  }, [ref])
}
