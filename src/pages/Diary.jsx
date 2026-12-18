import { useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { notesApi } from '../lib/store'
import { diaryDate, isDay } from '../lib/diary'
import { toast } from '../lib/toast'

// /diary/2026-12-17: abre a nota daquele dia, ou uma em branco que só é salva quando se escreve
export default function Diary() {
  const { day } = useParams()
  const navigate = useNavigate()
  useEffect(() => {
    let on = true
    if (!isDay(day)) return navigate('/', { replace: true })
    notesApi.list().then((notes) => {
      if (!on) return
      const note = notes.find((n) => diaryDate(n) === day)
      if (note) navigate(`/note/${note.id}`, { replace: true })
      else navigate(`/note/${crypto.randomUUID?.() || Date.now()}`, { replace: true, state: { diary: day } })
    }).catch((e) => on && toast(e.message || String(e)))
    return () => { on = false }
  }, [day, navigate])
  return null
}
