import { useEffect, useState } from 'react'
import { Play, Pause, Square } from 'lucide-react'
import { habitStore } from '../storage'
import { localDateStr } from '../utils'
import type { HabitDef } from '../types'

const KEY = 'ht_timer'
interface TimerState { habitId: string; startedAt: number | null; accMs: number }

function load(habitId: string): TimerState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TimerState | null
    if (s && s.habitId === habitId) return s
  } catch { /* ignore */ }
  return { habitId, startedAt: null, accMs: 0 }
}
const persist = (s: TimerState) => localStorage.setItem(KEY, JSON.stringify(s))
/** Longest believable session. Past this the timer was surely left running. */
const maxMinutes = (h: HabitDef) => Math.max(60, h.target * 3)
const elapsedMs = (s: TimerState) => s.accMs + (s.startedAt ? Date.now() - s.startedAt : 0)

function clock(ms: number): string {
  const t = Math.floor(ms / 1000)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** Stopwatch that adds real minutes to a "minutes" habit. Survives closing the app (uses timestamps). */
export default function HabitTimer({ habit, date, onChange }: { habit: HabitDef; date: string; onChange: () => void }) {
  const [state, setState] = useState(() => load(habit.id))
  const [, tick] = useState(0)
  const [actual, setActual] = useState(String(habit.target))

  useEffect(() => {
    if (!state.startedAt) return
    const t = setInterval(() => tick(x => x + 1), 1000)
    return () => clearInterval(t)
  }, [state.startedAt])

  const update = (s: TimerState) => { persist(s); setState(s) }
  const running = state.startedAt !== null
  const ms = elapsedMs(state)
  const limit = maxMinutes(habit)
  const forgotten = ms >= limit * 60000
  const saved = habitStore.valueFor(habit.id, date)
  const total = saved + Math.floor(ms / 60000)

  const start = () => update({ ...state, startedAt: Date.now() })
  const pause = () => update({ ...state, accMs: elapsedMs(state), startedAt: null })
  const record = (minutes: number, day: string) => {
    if (minutes > 0) habitStore.setValue(habit.id, day, habitStore.valueFor(habit.id, day) + minutes)
    update({ habitId: habit.id, startedAt: null, accMs: 0 })
    onChange()
  }
  const finish = () => {
    // the limit may have passed since the last render (phone asleep): ask instead of saving
    if (elapsedMs(state) >= limit * 60000) { tick(x => x + 1); return }
    record(Math.floor(elapsedMs(state) / 60000), date)
  }

  if (forgotten) {
    const day = state.startedAt ? localDateStr(new Date(state.startedAt)) : date
    const minutes = Math.floor(Number(actual))
    const valid = minutes >= 1 && minutes <= limit
    return (
      <div className="mt-2 w-full space-y-2">
        <p className="text-sm text-amber-300">
          El temporizador pasó de {limit} minutos y no se guardó nada. ¿Cuántos minutos hiciste{day !== date ? ` el ${day.slice(8)}/${day.slice(5, 7)}` : ''}?
        </p>
        <div className="flex gap-2 flex-wrap">
          <input type="number" inputMode="numeric" min={1} max={limit} value={actual} aria-label="Minutos reales"
            onChange={e => setActual(e.target.value)} className="h-10 w-20 px-3 rounded-lg bg-slate-700 text-sm" />
          <button disabled={!valid} onClick={() => record(minutes, day)}
            className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm disabled:opacity-50">Guardar</button>
          <button onClick={() => record(0, day)} className="h-10 px-4 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm">Descartar</button>
        </div>
      </div>
    )
  }

  const minOk = habit.minTarget != null && total >= habit.minTarget
  const fullOk = total >= habit.target

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-mono text-lg tabular-nums">{clock(ms)}</span>
        <span className={fullOk ? 'text-emerald-400' : 'text-slate-400'}>
          {total} / {habit.target} {habit.unit ?? 'min'}
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-700 overflow-hidden">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, (total / habit.target) * 100)}%` }} />
      </div>
      {!fullOk && minOk && <p className="text-xs text-emerald-400">Mínimo cumplido: la racha sigue. Si puedes, completa los {habit.target}.</p>}
      {!minOk && habit.minTarget != null && <p className="text-xs text-slate-400">Con {habit.minTarget} min ya mantienes la racha.</p>}
      <div className="flex gap-2">
        {running ? (
          <button onClick={pause} className="h-10 px-4 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm flex items-center gap-1.5"><Pause size={16} />Pausa</button>
        ) : (
          <button onClick={start} className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm flex items-center gap-1.5">
            <Play size={16} />{ms > 0 ? 'Reanudar' : 'Empezar'}
          </button>
        )}
        {ms >= 60000 && (
          <button onClick={finish} className="h-10 px-4 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm flex items-center gap-1.5"><Square size={14} />Terminar y guardar</button>
        )}
      </div>
    </div>
  )
}
