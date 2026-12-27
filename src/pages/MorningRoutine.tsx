import { useState } from 'react'
import { Check, Plus, Trash2, ChevronUp, ChevronDown, Pencil, Sunrise } from 'lucide-react'
import { morningStore, habitStore } from '../storage'
import { uid, today } from '../utils'
import type { MorningStep } from '../types'
import Card from '../components/Card'
import HabitTimer from '../components/HabitTimer'

/** Compact card shown in the daily checklist; opens the morning routine view. */
export function MorningSummaryCard({ date, onOpen }: { date: string; onOpen: () => void }) {
  const steps = morningStore.getSteps()
  const done = steps.filter(s => morningStore.isDone(s, date)).length
  const complete = steps.length > 0 && done === steps.length
  return (
    <button onClick={onOpen} className="w-full text-left">
      <Card className={`border transition-colors hover:bg-slate-700/60 ${complete ? 'border-emerald-500/40' : 'border-transparent'}`}>
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl shrink-0 ${complete ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-300'}`}>
            <Sunrise size={22} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold">Rutina de la mañana</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {steps.length === 0 ? 'Sin pasos: toca para agregar' : `${done} de ${steps.length} pasos`}
            </p>
          </div>
          <span className="text-xs text-emerald-400">Abrir</span>
        </div>
      </Card>
    </button>
  )
}

export default function MorningRoutine({ date, onChange }: { date: string; onChange: () => void }) {
  const [steps, setSteps] = useState(morningStore.getSteps())
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [, setTick] = useState(0)

  const persist = (next: MorningStep[]) => { setSteps(next); morningStore.setSteps(next); onChange() }
  const toggle = (s: MorningStep) => {
    if (s.auto === 'weight' && morningStore.isDone(s, date)) return // auto-completed by a logged weight
    morningStore.toggle(s.id, date); setTick(t => t + 1); onChange()
  }
  const add = () => {
    const name = draft.trim()
    if (!name) return
    persist([...steps, { id: uid(), name }]); setDraft('')
  }
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= steps.length) return
    const next = [...steps]; [next[i], next[j]] = [next[j], next[i]]; persist(next)
  }

  const done = steps.filter(s => morningStore.isDone(s, date)).length
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0

  return (
    <div className="space-y-3 max-w-lg">
      <Card>
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-slate-300">{done} de {steps.length} pasos</span>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-emerald-400">{pct}%</span>
            <button onClick={() => setEditing(e => !e)}
              className={`h-9 px-3 rounded-lg text-sm flex items-center gap-1.5 ${editing ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-200 hover:bg-slate-600'}`}>
              {editing ? <><Check size={15} />Listo</> : <><Pencil size={15} />Editar</>}
            </button>
          </div>
        </div>
        <div className="h-2 rounded-full bg-slate-700 overflow-hidden">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
      </Card>

      {steps.length === 0 && !editing && (
        <p className="text-sm text-slate-400 px-1">No hay pasos. Toca “Editar” para agregar el primero.</p>
      )}

      {steps.map((s, i) => {
        const isDone = morningStore.isDone(s, date)
        const habit = s.auto === 'habit' ? habitStore.getDefs().find(h => h.id === s.habitId) : undefined
        return (
          <Card key={s.id} className={`border ${isDone && !editing ? 'border-emerald-500/40' : 'border-transparent'}`}>
            <div className="flex items-center gap-3">
              {editing ? (
                <>
                  <input value={s.name} aria-label="Nombre del paso"
                    onChange={e => persist(steps.map(x => x.id === s.id ? { ...x, name: e.target.value } : x))}
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-slate-700 text-slate-100 outline-none focus:ring-1 focus:ring-emerald-500" />
                  <button aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)} className="w-9 h-9 rounded-lg bg-slate-700 flex items-center justify-center disabled:opacity-30"><ChevronUp size={16} /></button>
                  <button aria-label="Bajar" disabled={i === steps.length - 1} onClick={() => move(i, 1)} className="w-9 h-9 rounded-lg bg-slate-700 flex items-center justify-center disabled:opacity-30"><ChevronDown size={16} /></button>
                  <button aria-label="Eliminar paso" onClick={() => persist(steps.filter(x => x.id !== s.id))} className="w-9 h-9 rounded-lg bg-slate-700 text-red-400 flex items-center justify-center"><Trash2 size={16} /></button>
                </>
              ) : (
                <>
                  <div className="flex-1 min-w-0">
                    <span className={`font-medium ${isDone ? 'text-slate-400 line-through' : ''}`}>{s.name}</span>
                    {s.auto === 'weight' && isDone && <p className="text-xs text-emerald-400">Peso registrado hoy</p>}
                    {s.auto === 'habit' && habit && date === today() && (
                      <HabitTimer habit={habit} date={date} onChange={() => { setTick(t => t + 1); onChange() }} />
                    )}
                    {s.auto === 'habit' && habit && date !== today() && (
                      <p className="text-xs text-slate-400">{habitStore.valueFor(habit.id, date)} / {habit.target} min registrados</p>
                    )}
                  </div>
                  {s.auto === 'habit' ? (
                    <span className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 self-start ${
                      isDone ? 'bg-emerald-500 text-white' : 'border-2 border-slate-600 text-transparent'}`}><Check size={22} /></span>
                  ) : (
                    <button aria-label={isDone ? 'Desmarcar' : 'Marcar como hecho'} onClick={() => toggle(s)}
                      className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isDone ? 'bg-emerald-500 text-white' : 'border-2 border-slate-600 text-transparent hover:border-emerald-500'}`}>
                      <Check size={22} />
                    </button>
                  )}
                </>
              )}
            </div>
          </Card>
        )
      })}

      {editing && (
        <Card>
          <form onSubmit={e => { e.preventDefault(); add() }} className="flex gap-2">
            <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="Nuevo paso (ej. Tomar agua)"
              className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-slate-700 text-slate-100 placeholder:text-slate-500 outline-none focus:ring-1 focus:ring-emerald-500" />
            <button type="submit" className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 text-sm"><Plus size={16} />Agregar</button>
          </form>
        </Card>
      )}
    </div>
  )
}
