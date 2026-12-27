import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { exerciseStore, workoutPlanStore, splitCalendarStore, refreshTodayScore } from '../storage'
import { uid } from '../utils'
import { SYNC_EVENT } from '../sync'
import {
  isStarted, isTimed, loadDay, makeItem, planTemplates, saveDay, withRoutine, withTemplate,
  type GymDay, type GymItem,
} from '../gymDay'
import { fmtSet } from '../shareSession'
import type { ExerciseEntry } from '../types'
import SetEditor, { cleanSets } from './SetEditor'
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

  const saveItem = (item: GymItem, logged?: ExerciseEntry) => {
    const sets = cleanSets(item.sets)
    if (!sets.length) return
    const id = logged?.id ?? uid()
    const pr = !isTimed(item.name) && Math.max(...sets.map(s => s.weight)) > exerciseStore.getPR(item.name, id)
    if (logged) exerciseStore.update({ ...logged, sets, pr })
    else exerciseStore.add({ id, date, name: item.name, category: 'strength', sets, pr })
    patchItem(item.key, { savedId: id, editing: false })
    refreshTodayScore()
    onSaved()
  }

  // Reopen with what is logged now, plus blank rows for the planned sets still missing.
  const editItem = (item: GymItem, logged: ExerciseEntry) => {
    const last = logged.sets.at(-1)
    const missing = Math.max(0, item.sets.length - logged.sets.length)
    patchItem(item.key, {
      savedId: logged.id, editing: true,
      sets: [...logged.sets, ...Array.from({ length: missing }, () => ({ reps: 0, weight: last?.weight ?? 0, unit: last?.unit ?? 'kg' as const }))],
    })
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
        const entry = loggedToday.find(e => e.id === item.savedId)
          ?? (isStarted(item) ? undefined : loggedToday.find(e => e.name === item.name))
        const saved = !!entry && !item.editing
        return (
          <Card key={item.key} className={`space-y-2 ${saved ? 'border border-emerald-500/40' : ''}`}>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium flex-1">{item.name}</span>
              <span className="text-xs text-slate-400">{item.target}</span>
              {entry ? <Check size={16} className="text-emerald-400" /> : (
                <button aria-label={`Quitar ${item.name}`} onClick={() => setItems(items => items.filter(it => it.key !== item.key))}
                  className="text-slate-500 p-1"><Trash2 size={14} /></button>
              )}
            </div>

            {saved && (
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-0.5">
                  {entry.sets.map((x, i) => <p key={i} className="text-xs text-slate-300">{i + 1}. {fmtSet(x)}</p>)}
                </div>
                <button onClick={() => editItem(item, entry)}
                  className="flex items-center gap-1 bg-slate-700 rounded-lg px-3 py-2 text-xs text-emerald-400">
                  <Pencil size={12} /> Editar / + serie
                </button>
              </div>
            )}

            {!saved && (
              <>
                <SetEditor sets={item.sets} timed={isTimed(item.name)} onChange={sets => patchItem(item.key, { sets })} />
                <button onClick={() => saveItem(item, entry)} disabled={!cleanSets(item.sets).length}
                  className="w-full bg-emerald-600 rounded-lg py-2.5 text-sm font-medium disabled:opacity-40">
                  {entry ? 'Guardar cambios' : 'Guardar ejercicio'}
                </button>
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
