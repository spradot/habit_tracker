import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import { exerciseStore, workoutPlanStore, splitCalendarStore } from '../storage'
import { DEFAULT_PLAN_TEMPLATES } from '../exerciseData'
import { today, uid, localDateStr } from '../utils'
import { SYNC_EVENT } from '../sync'
import Card from './Card'

const DAYS_AHEAD = 14
const WEEKDAYS = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']] as const

function upcomingDays(): Date[] {
  return Array.from({ length: DAYS_AHEAD }, (_, i) => {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    d.setDate(d.getDate() + i)
    return d
  })
}

export default function SplitCalendar() {
  const [plan, setPlan] = useState(() => workoutPlanStore.getActive())
  const [calendar, setCalendar] = useState(() => splitCalendarStore.get())
  useEffect(() => {
    const reload = () => { setPlan(workoutPlanStore.getActive()); setCalendar(splitCalendarStore.get()) }
    window.addEventListener(SYNC_EVENT, reload)
    return () => window.removeEventListener(SYNC_EVENT, reload)
  }, [])
  const [gymDays, setGymDays] = useState<number[]>([1, 2, 4, 5])

  if (!plan) {
    const load = () => {
      const next = {
        id: uid(), name: 'My 4-Day Split', schedule: {}, templates: DEFAULT_PLAN_TEMPLATES,
        floating: true, createdAt: today(), active: true,
      }
      workoutPlanStore.add(next)
      setPlan(next)
    }
    return (
      <button onClick={load} className="w-full bg-emerald-600/20 border border-emerald-600/40 rounded-xl py-3 text-sm text-emerald-300 font-medium">
        Cargar mi split de 4 días para agendarlo
      </button>
    )
  }

  const splits = plan.templates.filter(t => !t.isRest)
  const update = (next: Record<string, string>) => {
    splitCalendarStore.save(next)
    setCalendar(next)
  }

  // Rotate the splits over the chosen weekdays, continuing after the last one trained.
  const autoFill = () => {
    const past = exerciseStore.getAll().filter(e => e.date <= today())
    const dates = [...new Set(past.map(e => e.date))].sort().reverse()
    let next = 0
    for (const date of dates) {
      const match = workoutPlanStore.matchTemplate(past.filter(e => e.date === date).map(e => e.name))
      if (match) {
        next = splits.findIndex(t => t.id === match.id) + 1
        break
      }
    }
    const filled = { ...calendar }
    for (const day of upcomingDays()) {
      if (exerciseStore.forDate(localDateStr(day)).length) continue // already trained
      filled[localDateStr(day)] = !plan.floating ? plan.schedule[day.getDay()] ?? 'rest'
        : gymDays.includes(day.getDay()) ? splits[next++ % splits.length].id : 'rest'
    }
    update(filled)
  }

  return (
    <div className="space-y-3">
      <Card className="space-y-3">
        <p className="text-sm font-medium">{plan.floating ? 'Días que vas al gym' : plan.name}</p>
        {plan.floating && <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map(([dow, label]) => (
            <button key={dow}
              onClick={() => setGymDays(d => d.includes(dow) ? d.filter(x => x !== dow) : [...d, dow])}
              className={`h-9 rounded-lg text-xs font-medium ${gymDays.includes(dow) ? 'bg-emerald-600' : 'bg-slate-700 text-slate-400'}`}>
              {label}
            </button>
          ))}
        </div>}
        <button onClick={autoFill} disabled={!splits.length}
          className="w-full bg-emerald-600 rounded-xl py-2.5 text-sm font-medium disabled:opacity-40">
          Rellenar próximos {DAYS_AHEAD} días
        </button>
      </Card>

      {upcomingDays().map(day => {
        const date = localDateStr(day)
        const done = exerciseStore.forDate(date).length > 0
        return (
          <Card key={date} className="flex items-center gap-3">
            <span className={`w-24 shrink-0 text-sm capitalize ${date === today() ? 'text-amber-400 font-semibold' : 'text-slate-300'}`}>
              {day.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })}
            </span>
            <select aria-label={`Split del ${date}`} value={calendar[date] ?? ''}
              onChange={e => update({ ...calendar, [date]: e.target.value })}
              className="flex-1 min-w-0 bg-slate-700 rounded-lg px-2 py-2 text-sm outline-none">
              <option value="">Sin definir</option>
              <option value="rest">Descanso</option>
              {splits.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {done && <CheckCircle2 size={16} className="shrink-0 text-emerald-400" />}
          </Card>
        )
      })}
    </div>
  )
}
