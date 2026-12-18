// Gravação de voz com auto-parada por silêncio.
// Retorna { promise, stop }: a promise resolve com o Blob do áudio quando para
// (por silêncio, tempo máximo ou stop() manual). onLevel recebe a amplitude (0..1).
// onStream recebe o MediaStream aberto (ex.: pra desenhar uma waveform sem abrir outro microfone).
export function recordVoice({ onLevel, onStream, silenceMs = 2000, maxMs = 60000 } = {}) {
  let stopFn = () => {}
  let early = false // stop() antes de o microfone abrir
  const promise = new Promise((resolve, reject) => {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (early) {
          stream.getTracks().forEach((t) => t.stop())
          resolve(new Blob([]))
          return
        }
        onStream?.(stream)
        const mime = mimeType()
        const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
        const chunks = []
        recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)

        const audioCtx = new (window.AudioContext || window.webkitAudioContext)()
        const srcNode = audioCtx.createMediaStreamSource(stream)
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 256
        srcNode.connect(analyser)
        const buf = new Uint8Array(analyser.frequencyBinCount)

        let raf = 0
        let stopped = false
        const started = performance.now()
        let lastSound = started
        let spoke = false

        recorder.onstop = () => {
          cancelAnimationFrame(raf)
          stream.getTracks().forEach((t) => t.stop())
          try { audioCtx.close() } catch {}
          resolve(new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' }))
        }
        stopFn = () => {
          if (stopped) return
          stopped = true
          try { recorder.state !== 'inactive' && recorder.stop() } catch {}
        }

        const tick = () => {
          analyser.getByteTimeDomainData(buf)
          let sum = 0
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128
            sum += v * v
          }
          const rms = Math.sqrt(sum / buf.length)
          onLevel?.(Math.min(1, rms * 3.4))

          const now = performance.now()
          if (rms > 0.04) {
            lastSound = now
            spoke = true
          }
          if ((spoke && now - lastSound > silenceMs) || now - started > maxMs) {
            stopFn()
            return
          }
          raf = requestAnimationFrame(tick)
        }

        recorder.start()
        tick()
      })
      .catch(reject)
  })
  return {
    promise,
    stop: () => { early = true; stopFn() },
  }
}

const mimeType = () =>
  ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || ''

const PAUSE_MS = 700 // pausa que fecha uma frase
const MIN_MS = 3000 // frase mais curta que isto espera uma pausa maior: menos requisições
const LONG_PAUSE_MS = 1500
const LONG_MS = 12000 // fala sem respiro: daqui em diante qualquer brecha serve
const MAX_MS = 24000
const IDLE_MS = 2000 // trecho mudo é jogado fora (o Whisper inventa frases no silêncio)
const VOICED_MS = 160 // menos fala que isto é um estalo, não uma palavra

// Grava em frases: cada pausa fecha um áudio completo e chama onPhrase(blob) uma única vez.
// promise resolve depois da última frase. silenceMs: tempo mudo que encerra tudo;
// endMs: o mesmo, depois que a pessoa já falou alguma coisa.
export function recordPhrases({ onLevel, onPhrase, silenceMs = Infinity, endMs = silenceMs, maxMs = 300000 }) {
  let stopFn = () => {}
  let early = false
  const promise = (async () => navigator.mediaDevices.getUserMedia({ audio: true }))().then((stream) => new Promise((resolve) => {
    const free = () => stream.getTracks().forEach((t) => t.stop())
    if (early) { free(); resolve(); return }
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    ctx.createMediaStreamSource(stream).connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)
    const mime = mimeType()

    const open = () => {
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      const chunks = []
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      recorder.start()
      return { recorder, chunks, at: performance.now(), voiced: 0 }
    }
    // entrega a frase (ou descarta, se ninguém falou)
    const close = (p) => new Promise((done) => {
      p.recorder.onstop = () => {
        if (p.voiced >= VOICED_MS) onPhrase(new Blob(p.chunks, { type: p.recorder.mimeType || mime || 'audio/webm' }))
        done()
      }
      try { p.recorder.stop() } catch { done() }
    })
    // a próxima começa a gravar antes de a atual parar: nada se perde na troca
    const next = () => { const old = now; now = open(); close(old) }

    const started = performance.now()
    let now = open()
    let sound = started // última vez que houve fala
    let before = started
    let spoke = false
    let floor = 0.01 // ruído do ambiente
    let raf = 0
    stopFn = () => {
      if (!raf) return
      cancelAnimationFrame(raf)
      raf = 0
      close(now).then(() => { free(); ctx.close().catch(() => {}); resolve() })
    }
    const tick = () => {
      raf = requestAnimationFrame(tick)
      analyser.getByteTimeDomainData(buf)
      let sum = 0
      for (const b of buf) sum += ((b - 128) / 128) ** 2
      const rms = Math.sqrt(sum / buf.length)
      onLevel?.(Math.min(1, rms * 3.4))
      const t = performance.now()
      const step = Math.min(100, t - before)
      before = t
      floor += (rms - floor) * (rms < floor ? 0.2 : 0.002)
      if (rms > Math.min(0.04, Math.max(0.012, floor * 3))) { sound = t; now.voiced += step }
      if (now.voiced >= VOICED_MS) spoke = true

      const quiet = t - sound, age = t - now.at
      if (t - started > maxMs || quiet > (spoke ? endMs : silenceMs)) return stopFn()
      if (now.voiced < VOICED_MS) { if (age > IDLE_MS && quiet > 300) next() }
      else if (quiet > (age > LONG_MS ? 250 : age > MIN_MS ? PAUSE_MS : LONG_PAUSE_MS) || age > MAX_MS) next()
    }
    raf = requestAnimationFrame(tick)
  }))
  return { promise, stop: () => { early = true; stopFn() } }
}
