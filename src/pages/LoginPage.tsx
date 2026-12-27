import { useState } from 'react'
import { Dumbbell } from 'lucide-react'
import { signIn, skipLogin } from '../auth'

const input = 'w-full bg-slate-700 rounded-xl px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const message = await signIn(email.trim(), password)
    if (message) {
      setError(message)
      setBusy(false)
    } else location.reload()
  }

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4">
        <div className="text-center space-y-2 mb-6">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center"><Dumbbell size={32} /></div>
          <h1 className="text-2xl font-bold">HabitTrack</h1>
          <p className="text-sm text-slate-400">Inicia sesión para sincronizar tus datos</p>
        </div>
        <input aria-label="Correo" type="email" autoComplete="username" autoCapitalize="none" required placeholder="Correo"
          className={input} value={email} onChange={e => setEmail(e.target.value)} />
        <input aria-label="Contraseña" type="password" autoComplete="current-password" required placeholder="Contraseña"
          className={input} value={password} onChange={e => setPassword(e.target.value)} />
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <button disabled={busy} className="w-full bg-emerald-600 rounded-xl py-3 text-sm font-medium disabled:opacity-50">
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <button type="button" onClick={() => { skipLogin(); location.reload() }} className="w-full py-2 text-sm text-slate-400">
          Seguir sin sesión en este dispositivo
        </button>
      </form>
    </div>
  )
}
