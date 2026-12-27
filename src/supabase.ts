import { createClient } from '@supabase/supabase-js'

const CONFIG_KEY = 'ht_supabase'
export const AUTH_STORAGE_KEY = 'ht_auth'
export const DEFAULT_SUPABASE_URL = 'https://ursjytenjmaeazmijtaw.supabase.co'

interface SupabaseConfig { url: string; key: string }

/** Connection entered in Settings; it stays on this device and wins over the build-time variables. */
export function storedConfig(): SupabaseConfig | null {
  try {
    return JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null')
  } catch {
    return null
  }
}

export function saveConfig(config: SupabaseConfig | null) {
  if (config) localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
  else localStorage.removeItem(CONFIG_KEY)
}

/** True for keys that bypass row level security and must never live in a client app. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  try {
    return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'
  } catch {
    return false
  }
}

const stored = storedConfig()
const url = stored?.url ?? (import.meta.env.VITE_SUPABASE_URL as string)
const key = stored?.key ?? ((import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string)

export const supabase = url && key
  ? createClient(url, key, { auth: { storageKey: AUTH_STORAGE_KEY, detectSessionInUrl: false } })
  : null
