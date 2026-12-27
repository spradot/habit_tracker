import { Trash2 } from 'lucide-react'
import type { ExerciseSet } from '../types'

/** Drops rows left blank, so an exercise can be saved halfway through. */
export function cleanSets(sets: ExerciseSet[]): ExerciseSet[] {
  return sets.filter(s => s.reps || s.durationSec).map(s => {
    const drops = s.drops?.filter(d => d.reps || d.weight)
    return { ...s, drops: drops?.length ? drops : undefined }
  })
}

const num = 'w-full min-w-0 bg-slate-700 rounded-lg px-2 py-2 text-sm text-center outline-none'

export default function SetEditor({ sets, timed, onChange }: {
  sets: ExerciseSet[]; timed: boolean; onChange: (sets: ExerciseSet[]) => void
}) {
  const patch = (i: number, p: Partial<ExerciseSet>) => onChange(sets.map((s, j) => j === i ? { ...s, ...p } : s))
  const patchDrop = (i: number, k: number, p: Partial<{ reps: number; weight: number }>) =>
    patch(i, { drops: sets[i].drops!.map((d, j) => j === k ? { ...d, ...p } : d) })
  const unit = sets[0]?.unit ?? 'kg'

  return (
    <div className="space-y-2">
      <div className="flex gap-2 items-center text-[10px] text-slate-500 text-center">
        <span className="w-4 shrink-0" />
        {timed ? <span className="flex-1">Segundos</span> : (
          <>
            <span className="flex-1">Reps</span>
            <button aria-label="Cambiar unidad" className="flex-1 underline decoration-dotted"
              onClick={() => onChange(sets.map(s => ({ ...s, unit: unit === 'kg' ? 'lbs' : 'kg' })))}>{unit === 'kg' ? 'Kg' : 'Lbs'}</button>
            <span className="flex-1">RIR</span>
          </>
        )}
        <span className="w-5 shrink-0" />
      </div>

      {sets.map((s, i) => (
        <div key={i} className="space-y-1.5">
          <div className="flex gap-2 items-center">
            <span className="w-4 shrink-0 text-xs text-slate-500">{i + 1}</span>
            {timed ? (
              <input aria-label={`Segundos serie ${i + 1}`} className={num} type="number" inputMode="numeric"
                value={s.durationSec || ''} onChange={e => patch(i, { durationSec: Number(e.target.value) })} />
            ) : (
              <>
                <input aria-label={`Reps serie ${i + 1}`} className={num} type="number" inputMode="numeric"
                  value={s.reps || ''} onChange={e => patch(i, { reps: Number(e.target.value) })} />
                <input aria-label={`Peso serie ${i + 1}`} className={num} type="number" inputMode="decimal" step="any"
                  value={s.weight || ''} onChange={e => patch(i, { weight: Number(e.target.value) })} />
                <input aria-label={`RIR serie ${i + 1}`} className={num} type="number" inputMode="numeric"
                  value={s.rir ?? ''} onChange={e => patch(i, { rir: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </>
            )}
            {sets.length > 1
              ? <button aria-label={`Quitar serie ${i + 1}`} onClick={() => onChange(sets.filter((_, j) => j !== i))} className="w-5 shrink-0 text-slate-500"><Trash2 size={14} /></button>
              : <span className="w-5 shrink-0" />}
          </div>

          {!timed && (
            <label className="flex items-center gap-2 pl-6 text-xs text-slate-400">
              <input type="checkbox" className="w-4 h-4 accent-emerald-500" checked={!!s.drops}
                onChange={e => patch(i, { drops: e.target.checked ? [{ reps: 0, weight: 0 }] : undefined })} />
              Drop set (bajar peso y seguir al fallo)
            </label>
          )}
          {s.drops?.map((drop, k) => (
            <div key={k} className="flex gap-2 items-center">
              <span className="w-4 shrink-0 text-xs text-amber-400">↓</span>
              <input aria-label={`Reps bajada ${k + 1}`} className={num} type="number" inputMode="numeric" placeholder="Reps"
                value={drop.reps || ''} onChange={e => patchDrop(i, k, { reps: Number(e.target.value) })} />
              <input aria-label={`Peso bajada ${k + 1}`} className={num} type="number" inputMode="decimal" step="any" placeholder="Peso"
                value={drop.weight || ''} onChange={e => patchDrop(i, k, { weight: Number(e.target.value) })} />
              <span className="w-full text-center text-xs text-slate-500">fallo</span>
              <span className="w-5 shrink-0" />
            </div>
          ))}
          {s.drops && (
            <button onClick={() => patch(i, { drops: [...s.drops!, { reps: 0, weight: 0 }] })}
              className="pl-6 text-xs text-amber-400">+ Bajar peso otra vez</button>
          )}
        </div>
      ))}

      <button className="text-xs text-emerald-400 py-1"
        onClick={() => {
          const last = sets.at(-1)
          onChange([...sets, { reps: 0, weight: last?.weight ?? 0, unit, ...(timed ? { durationSec: last?.durationSec ?? 0 } : {}) }])
        }}>+ Serie</button>
    </div>
  )
}
