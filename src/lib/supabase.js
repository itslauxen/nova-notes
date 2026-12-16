import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
// nova publishable key (sb_publishable_...); cai pra anon legacy se ainda usar
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured =
  !!url && !!key && !url.includes('SEU-PROJETO') && !/^sua-/.test(key)

// link de e-mail vencido ou já usado: o Supabase volta com o erro no hash da URL
// (lido antes do createClient, que consome o hash)
export const authLinkExpired = /error_code=otp_expired/.test(window.location.hash)

export const supabase = isSupabaseConfigured
  ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
  : null

if (!isSupabaseConfigured) {
  console.warn(
    '[NOVA] Supabase não configurado — usando armazenamento local (navegador). ' +
      'Preencha o .env para sincronizar na nuvem e habilitar login.',
  )
}
