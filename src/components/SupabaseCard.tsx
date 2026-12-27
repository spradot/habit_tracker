import { useEffect, useState } from 'react'
import { supabase, storedConfig, saveConfig, isSecretKey, AUTH_STORAGE_KEY, DEFAULT_SUPABASE_URL } from '../supabase'
import { pendingCount, resetSyncState, syncErrors, SYNC_EVENT } from '../sync'
import { accessProblem, hasSession, showLogin, signOut } from '../auth'
import Card from './Card'

const input = 'w-full bg-slate-700 rounded-xl px-3 py-2 text-sm outline-none'

export default function SupabaseCard() {
  const [url, setUrl] = useState(storedConfig()?.url ?? DEFAULT_SUPABASE_URL)
  const [key, setKey] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [, setTick] = useState(0)
  useEffect(() => {
    const refresh = () => setTick(t => t + 1)
    window.addEventListener(SYNC_EVENT, refresh)
    return () => window.removeEventListener(SYNC_EVENT, refresh)
  }, [])

  const connect = async () => {
    const config = { url: url.trim().replace(/\/+$/, ''), key: key.trim() }
    if (isSecretKey(config.key)) {
      setMsg('Esa es la clave secreta. Usa la pública (publishable o anon).')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch(`${config.url}/auth/v1/settings`, { headers: { apikey: config.key } })
      if (!res.ok) throw new Error(res.status === 401 ? 'la clave no es válida para esa URL' : `error ${res.status}`)
      resetSyncState()
      saveConfig(config)
      showLogin()
      location.reload()
    } catch (e) {
      setMsg(`No se pudo conectar: ${(e as { message?: string }).message ?? String(e)}`)
      setBusy(false)
    }
  }

  const logOut = async () => {
    if (!confirm('¿Cerrar sesión? Tus datos quedan guardados en este dispositivo.')) return
    await signOut()
    location.reload()
  }

  const disconnect = () => {
    const pending = pendingCount()
    if (!confirm(pending
      ? `Hay ${pending} cambios sin subir. Quedan en el celu y se intentan subir al reconectar. ¿Desconectar?`
      : '¿Desconectar Supabase? Tus datos del celu no se borran.')) return
    resetSyncState()
    localStorage.removeItem(AUTH_STORAGE_KEY)
    saveConfig(null)
    location.reload()
  }

  const errors = Object.entries(syncErrors)

  return (
    <Card className="space-y-3">
      <p className="text-sm font-medium">Supabase (sincronizar con Claude)</p>
      {supabase ? (
        <>
          <p className="text-xs text-slate-300">{accessProblem || 'Sincronización activa.'} {pendingCount()} cambios pendientes de subir.</p>
          {errors.map(([table, error]) => <p key={table} className="text-xs text-amber-400">{table}: {error}</p>)}
          {hasSession()
            ? <button onClick={logOut} className="w-full bg-slate-700 rounded-xl py-2 text-sm">Cerrar sesión</button>
            : <button onClick={() => { showLogin(); location.reload() }} className="w-full bg-emerald-600 rounded-xl py-2 text-sm font-medium">Iniciar sesión</button>}
          {storedConfig() && <button onClick={disconnect} className="w-full bg-slate-700 rounded-xl py-2 text-sm">Desconectar</button>}
        </>
      ) : (
        <>
          <p className="text-xs text-slate-400">Pega la clave pública (publishable o anon) de tu proyecto. Se guarda solo en este celu.</p>
          <input aria-label="URL de Supabase" className={input} value={url} onChange={e => setUrl(e.target.value)} autoCapitalize="none" />
          <input aria-label="Clave pública de Supabase" className={input} type="password" placeholder="Clave pública" value={key} onChange={e => setKey(e.target.value)} />
          <button onClick={connect} disabled={busy || !url.trim() || !key.trim()}
            className="w-full bg-emerald-600 rounded-xl py-2 text-sm font-medium disabled:opacity-50">
            {busy ? 'Conectando…' : 'Conectar'}
          </button>
        </>
      )}
      {msg && <p className="text-xs text-rose-400">{msg}</p>}
    </Card>
  )
}
