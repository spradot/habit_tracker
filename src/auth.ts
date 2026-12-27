import { supabase, AUTH_STORAGE_KEY } from './supabase'
import { setSyncAllowed } from './sync'

const SKIPPED_KEY = 'ht_login_skipped'

/** Read from storage, not from the server, so a signed-in device opens normally without signal. */
export const hasSession = () => localStorage.getItem(AUTH_STORAGE_KEY) !== null
export const needsLogin = () => !!supabase && !hasSession() && !localStorage.getItem(SKIPPED_KEY)
export const skipLogin = () => localStorage.setItem(SKIPPED_KEY, '1')
export const showLogin = () => localStorage.removeItem(SKIPPED_KEY)

/** Why sync is stopped, shown in Settings; empty when it is running. */
export let accessProblem = ''

/** Sync only runs for the owner: any other account would read empty tables. */
export async function checkAccess(): Promise<boolean> {
  let allowed = false
  if (!supabase || !hasSession()) accessProblem = 'Sin sesión iniciada. Lo que anotes queda en este dispositivo.'
  else {
    const { data, error } = await supabase.rpc('is_owner')
    allowed = data === true
    accessProblem = allowed ? ''
      : error?.code === 'PGRST202' ? 'Falta ejecutar supabase/auth.sql en Supabase.'
      : error ? `Sin conexión con Supabase: ${error.message}`
      : 'Esta cuenta no es la dueña de los datos.'
  }
  setSyncAllowed(allowed)
  return allowed
}

/** Returns an error message, or null when signed in. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase!.auth.signInWithPassword({ email, password })
  if (!error) return null
  if (error.code === 'invalid_credentials') return 'Correo o contraseña incorrectos.'
  if (error.code === 'email_not_confirmed') return 'Falta confirmar el usuario en Supabase.'
  return `No se pudo iniciar sesión: ${error.message}`
}

export async function signOut() {
  await supabase?.auth.signOut({ scope: 'local' })
  localStorage.removeItem(AUTH_STORAGE_KEY)
  showLogin()
}
