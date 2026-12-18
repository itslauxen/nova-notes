// As cinco barrinhas da voz (.dictation-bars). meter(el) devolve draw(volume) e reset().
export const BARS = '<i></i><i></i><i></i><i></i><i></i>'
// a do meio segue a voz na hora; as vizinhas repetem com atraso, e ela se espalha do centro
const LAG = [9, 4, 0, 5, 11] // em quadros

export function meter(el) {
  const past = Array(12).fill(0)
  let peak = 0.15 // volume mais alto há pouco: voz baixa ou alta usam a altura toda
  return {
    draw(l) {
      past.pop()
      peak = Math.max(0.15, l, peak * 0.997)
      past.unshift((l / peak) ** 1.3)
      LAG.forEach((n, i) => el.children[i].style.setProperty('--h', past[n].toFixed(2)))
    },
    reset() {
      past.fill(0)
      peak = 0.15
    },
  }
}
