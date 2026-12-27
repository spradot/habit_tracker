import { useCallback, useEffect, useState } from 'react'
import { Check, Target } from 'lucide-react'
import { today } from '../utils'
import HabitTimer from './HabitTimer'
import { dueReminders, itemsFor, pickFrog, reminderStore, onNotificationTapped, SNOOZE_HOURS, type PendingItem, type Reminder } from '../reminders'

interface Active { reminders: Reminder[]; items: PendingItem[]; frog: string | null }

/** Full-screen checklist that can only be completed or postponed, shown when a reminder time has passed and things are pending. */
export default function ReminderOverlay({ onClose }: { onClose: () => void }) {
  const [active, setActive] = useState<Active | null>(null)
  const [, setTick] = useState(0)

  const check = useCallback(() => {
    if (active) return
    const due = dueReminders()
    if (!due.length) return
    const date = today()
    const pending = itemsFor(due.map(r => r.scope), date).filter(i => !i.isDone())
    if (!pending.length) { reminderStore.ack(date, due.map(r => r.id)); return }
    setActive({ reminders: due, items: pending, frog: pickFrog(pending) })
  }, [active])

  useEffect(() => {
    check()
    const timer = setInterval(check, 20_000)
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    const offTap = onNotificationTapped(() => { reminderStore.clearSnooze(); check() })
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); offTap() }
  }, [check])

  if (!active) return null

  const left = active.items.filter(i => !i.isDone()).length
  const finished = left === 0
  const names = active.reminders.map(r => r.label).join(' · ')

  const finish = () => {
    reminderStore.ack(today(), active.reminders.map(r => r.id))
    setActive(null)
    onClose()
  }

  const postpone = () => {
    reminderStore.snooze()
    setActive(null)
    onClose()
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Pendientes del día"
      className="fixed inset-0 z-[100] bg-slate-950 flex flex-col overflow-y-auto">
      <div className="mx-auto w-full max-w-lg p-5 pt-10 flex-1 flex flex-col">
        <div className="flex items-center justify-between gap-3 min-h-11">
          <p className="text-xs uppercase tracking-wide text-emerald-400">{names}</p>
          {!finished && (
            <button onClick={postpone} className="shrink-0 h-11 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm text-slate-200">
              Más tarde ({SNOOZE_HOURS} h)
            </button>
          )}
        </div>
        <h1 className="text-2xl font-bold mt-1">{finished ? '¡Todo listo!' : `Te faltan ${left}`}</h1>
        <p className="text-sm text-slate-400 mt-1">
          {finished ? 'Completaste lo pendiente. Buen trabajo.' : 'Marca todo para continuar. Empieza por lo más importante.'}
        </p>

        <div className="mt-6 space-y-3 flex-1">
          {active.items.map(item => {
            const done = item.isDone()
            const frog = item.key === active.frog && !done
            const cls = `w-full flex items-start gap-3 text-left p-4 rounded-2xl border transition-colors ${
              done ? 'bg-slate-900 border-emerald-500/40'
              : frog ? 'bg-amber-500/10 border-amber-500/50' : 'bg-slate-800 border-transparent'}`
            const body = (
              <>
                <div className="flex-1 min-w-0">
                  {frog && <p className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-amber-400 mb-0.5"><Target size={12} />Tu sapo de hoy: empieza por este</p>}
                  <p className={`font-medium ${done ? 'text-slate-500 line-through' : ''}`}>{item.label}</p>
                  {item.detail && <p className="text-xs text-slate-400 mt-0.5">{item.detail}</p>}
                  {item.timer && (
                    <HabitTimer habit={item.timer} date={today()} onChange={() => setTick(t => t + 1)} />
                  )}
                </div>
                <span className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                  done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-600 text-transparent'}`}>
                  <Check size={22} />
                </span>
              </>
            )
            return item.timer
              ? <div key={item.key} className={cls}>{body}</div>
              : <button key={item.key} className={cls} onClick={() => { item.toggle(); setTick(t => t + 1) }}>{body}</button>
          })}
        </div>

        <button disabled={!finished} onClick={finish}
          className="mt-6 h-12 rounded-xl bg-emerald-600 enabled:hover:bg-emerald-500 text-white font-semibold disabled:opacity-30 disabled:cursor-not-allowed">
          {finished ? 'Continuar' : `Faltan ${left} para continuar`}
        </button>
      </div>
    </div>
  )
}
