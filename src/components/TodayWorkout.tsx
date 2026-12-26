import { useEffect, useState } from 'react'
import { Check, Plus, Trash2 } from 'lucide-react'
import { exerciseStore, workoutPlanStore, splitCalendarStore, refreshTodayScore } from '../storage'
import { uid } from '../utils'
import { SYNC_EVENT } from '../sync'
import {
  isStarted, isTimed, loadDay, makeItem, planTemplates, saveDay, withRoutine, withTemplate,
  type GymDay, type GymItem,
} from '../gymDay'
import type { ExerciseSet } from '../types'
import Card from './Card'

/** Render with key={date} so a new day starts from its own state. */
export default function TodayWorkout({ date, onSaved }: { date: string; onSaved: () => void }) {
  const [state, setState] = useState<GymDay>(() => loadDay(date))
  useEffect(() => { saveDay(date, state) }, [date, state])
  useEffect(() => {
    const reload = () => setState(loadDay(date))
    window.addEventListener(SYNC_EVENT, reload)
    return () => window.removeEventListener(SYNC_EVENT, reload)
  }, [date])

  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [pasteError, setPasteError] = useState(false)

  if (!workoutPlanStore.getActive()) return null

  const templates = planTemplates()
  const loggedToday = exerciseStore.forDate(date)
  const setItems = (fn: (items: GymItem[]) => GymItem[]) => setState(s => ({ ...s, items: fn(s.items) }))
  const patchItem = (key: string, patch: Partial<GymItem>) =>
    setItems(items => items.map(it => it.key === key ? { ...it, ...patch } : it))
  const patchSet = (item: GymItem, i: number, patch: Partial<ExerciseSet>) =>
    patchItem(item.key, { sets: item.sets.map((s, j) => j === i ? { ...s, ...patch } : s) })

  // Swap today's split: keep what was started, and hand today's split to the next day that had the new one.
  const changeSplit = (templateId: string) => {
    const calendar = { ...splitCalendarStore.get() }
    const current = state.templateId
    const other = Object.keys(calendar).sort().find(d => d > date && calendar[d] === templateId)
    if (other && current !== 'rest') calendar[other] = current
    calendar[date] = templateId
    splitCalendarStore.save(calendar)
    setState(s => withTemplate(s, templateId))
  }

  const saveItem = (item: GymItem) => {
    const sets = item.sets.filter(s => s.reps || s.durationSec)
    if (!sets.length) return
    const prevPR = exerciseStore.getPR(item.name)
    const id = uid()
    exerciseStore.add({
      id, date, name: item.name, category: 'strength', sets,
      pr: !isTimed(item.name) && Math.max(...sets.map(s => s.weight)) > prevPR,
    })
    patchItem(item.key, { savedId: id })
    refreshTodayScore()
    onSaved()
  }

  const importText = () => {
    const next = withRoutine(state, text, 'replace')
    setPasteError(!next)
    if (!next) return
    setState(next)
    setText('')
    setPasting(false)
  }

  const otherExercises = [...new Set(templates.flatMap(t => t.exercises.map(e => e.name)))]
    .filter(name => !state.items.some(it => it.name === name))

  const addExercise = (name: string) => {
    const planned = templates.flatMap(t => t.exercises).find(e => e.name === name)
    setItems(items => [...items, makeItem(name, planned?.targetSets ?? 3, planned?.targetReps ?? 10)])
  }

  const num = 'w-full min-w-0 bg-slate-700 rounded-lg px-2 py-2 text-sm text-center outline-none'

  return (
    <div className="space-y-2">
      <Card className="space-y-2">
        <p className="text-sm font-medium">Rutina de hoy</p>
        <select aria-label="Split de hoy" value={state.templateId} onChange={e => changeSplit(e.target.value)}
          className="w-full bg-slate-700 rounded-lg px-2 py-2 text-sm outline-none">
          <option value="rest">Descanso</option>
          {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </Card>

      {state.items.map(item => {
        const saved = loggedToday.some(e => e.id === item.savedId || (!isStarted(item) && e.name === item.name))
        const timed = isTimed(item.name)
        return (
          <Card key={item.key} className={`space-y-2 ${saved ? 'border border-emerald-500/40' : ''}`}>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium flex-1">{item.name}</span>
              <span className="text-xs text-slate-400">{item.target}</span>
              {saved ? <Check size={16} className="text-emerald-400" /> : (
                <button aria-label={`Quitar ${item.name}`} onClick={() => setItems(items => items.filter(it => it.key !== item.key))}
                  className="text-slate-500 p-1"><Trash2 size={14} /></button>
              )}
            </div>

            {!saved && (
              <>
                <div className="flex gap-2 text-[10px] text-slate-500 text-center">
                  <span className="w-4" />
                  {timed ? <span className="flex-1">Segundos</span> : (
                    <><span className="flex-1">Reps</span><span className="flex-1">Kg</span><span className="flex-1">RIR</span></>
                  )}
                </div>
                {item.sets.map((s, i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="flex gap-2 items-center">
                      <span className="w-4 text-xs text-slate-500">{i + 1}</span>
                      {timed ? (
                        <input aria-label={`Segundos serie ${i + 1}`} className={num} type="number" inputMode="numeric"
                          value={s.durationSec || ''} onChange={e => patchSet(item, i, { durationSec: Number(e.target.value) })} />
                      ) : (
                        <>
                          <input aria-label={`Reps serie ${i + 1}`} className={num} type="number" inputMode="numeric"
                            value={s.reps || ''} onChange={e => patchSet(item, i, { reps: Number(e.target.value) })} />
                          <input aria-label={`Peso serie ${i + 1}`} className={num} type="number" inputMode="decimal"
                            value={s.weight || ''} onChange={e => patchSet(item, i, { weight: Number(e.target.value) })} />
                          <input aria-label={`RIR serie ${i + 1}`} className={num} type="number" inputMode="numeric"
                            value={s.rir ?? ''} onChange={e => patchSet(item, i, { rir: e.target.value === '' ? undefined : Number(e.target.value) })} />
                        </>
                      )}
                    </div>

                    {!timed && (
                      <label className="flex items-center gap-2 pl-6 text-xs text-slate-400">
                        <input type="checkbox" className="w-4 h-4 accent-emerald-500" checked={!!s.drops}
                          onChange={e => patchSet(item, i, { drops: e.target.checked ? [{ reps: 0, weight: 0 }] : undefined })} />
                        Drop set (bajar peso y seguir al fallo)
                      </label>
                    )}
                    {s.drops?.map((drop, k) => (
                      <div key={k} className="flex gap-2 items-center">
                        <span className="w-4 text-xs text-amber-400">↓</span>
                        <input aria-label={`Reps bajada ${k + 1}`} className={num} type="number" placeholder="Reps" value={drop.reps || ''}
                          onChange={e => patchSet(item, i, { drops: s.drops!.map((d, j) => j === k ? { ...d, reps: Number(e.target.value) } : d) })} />
                        <input aria-label={`Peso bajada ${k + 1}`} className={num} type="number" placeholder="Kg" value={drop.weight || ''}
                          onChange={e => patchSet(item, i, { drops: s.drops!.map((d, j) => j === k ? { ...d, weight: Number(e.target.value) } : d) })} />
                        <span className="flex-1 text-xs text-slate-500">fallo</span>
                      </div>
                    ))}
                    {s.drops && (
                      <button onClick={() => patchSet(item, i, { drops: [...s.drops!, { reps: 0, weight: 0 }] })}
                        className="pl-6 text-xs text-amber-400">+ Bajar peso otra vez</button>
                    )}
                  </div>
                ))}
                <div className="flex items-center gap-3">
                  <button onClick={() => patchItem(item.key, { sets: [...item.sets, { ...item.sets.at(-1)!, reps: 0, rir: undefined, drops: undefined }] })}
                    className="text-xs text-emerald-400">+ Serie</button>
                  <button onClick={() => saveItem(item)} disabled={!isStarted(item)}
                    className="ml-auto bg-emerald-600 rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-40">Guardar ejercicio</button>
                </div>
              </>
            )}
          </Card>
        )
      })}

      <select aria-label="Agregar ejercicio de otro día" value="" onChange={e => addExercise(e.target.value)}
        className="w-full bg-slate-800 rounded-xl px-3 py-3 text-sm outline-none">
        <option value="" disabled>+ Agregar ejercicio de otro día…</option>
        {otherExercises.map(n => <option key={n} value={n}>{n}</option>)}
      </select>

      <button onClick={() => setPasting(p => !p)} className="w-full flex items-center justify-center gap-1 text-xs text-slate-400 py-1">
        <Plus size={14} /> Pegar rutina de Claude
      </button>
      {pasting && (
        <Card className="space-y-2">
          <textarea aria-label="Rutina de Claude" rows={5} value={text} onChange={e => setText(e.target.value)}
            placeholder={'Press mancuerna 4x10 @16\nCurl barra Z: 12x20 RIR2, 10x20 RIR1'}
            className="w-full bg-slate-700 rounded-lg p-2 text-sm outline-none" />
          {pasteError && <p className="text-xs text-rose-400">No reconocí ningún ejercicio. Usa una línea por ejercicio, como en el ejemplo.</p>}
          <button onClick={importText} className="w-full bg-emerald-600 rounded-lg py-2 text-sm">Cargar en hoy</button>
        </Card>
      )}
    </div>
  )
}
