import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { uid } from '../utils'
import {
  reminderStore, scheduleReminders, remindersPermission, requestRemindersPermission, type Reminder,
} from '../reminders'
import Card from './Card'

export default function RemindersCard() {
  const [list, setList] = useState<Reminder[]>(reminderStore.get())
  const [perm, setPerm] = useState<'granted' | 'denied' | 'unsupported'>('unsupported')

  useEffect(() => { remindersPermission().then(setPerm) }, [])

  const persist = (next: Reminder[]) => {
    setList(next); reminderStore.save(next); scheduleReminders().catch(console.warn)
  }
  const patch = (id: string, p: Partial<Reminder>) => persist(list.map(r => r.id === id ? { ...r, ...p } : r))
  const enableNotifications = async () => {
    const ok = await requestRemindersPermission()
    setPerm(ok ? 'granted' : 'denied')
    if (ok) scheduleReminders().catch(console.warn)
    else alert('Permite las notificaciones de HabitTrack en los ajustes de Android.')
  }

  return (
    <Card className="space-y-3">
      <div>
        <p className="text-sm font-medium">Recordatorios</p>
        <p className="text-xs text-slate-400 mt-0.5">
          A estas horas, si algo queda pendiente, la app muestra una pantalla que no se cierra hasta marcarlo todo.
        </p>
      </div>

      {perm === 'denied' && (
        <button onClick={enableNotifications} className="w-full h-10 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium">
          Activar notificaciones
        </button>
      )}
      {perm === 'unsupported' && (
        <p className="text-xs text-amber-400">Las notificaciones con la app cerrada solo funcionan en el APK. En el navegador, la pantalla aparece solo con la app abierta.</p>
      )}

      {list.map(r => (
        <div key={r.id} className="flex items-center gap-2">
          <input type="time" value={r.time} aria-label="Hora"
            onChange={e => e.target.value && patch(r.id, { time: e.target.value })}
            className="h-10 px-2 rounded-lg bg-slate-700 text-sm outline-none" />
          <input value={r.label} aria-label="Nombre" onChange={e => patch(r.id, { label: e.target.value })}
            className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-slate-700 text-sm outline-none" />
          <button aria-label={r.enabled ? 'Desactivar' : 'Activar'} onClick={() => patch(r.id, { enabled: !r.enabled })}
            className={`w-11 h-6 rounded-full relative shrink-0 transition-colors ${r.enabled ? 'bg-emerald-500' : 'bg-slate-600'}`}>
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${r.enabled ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
          <button aria-label="Eliminar" onClick={() => persist(list.filter(x => x.id !== r.id))}
            className="w-9 h-9 rounded-lg bg-slate-700 text-red-400 flex items-center justify-center shrink-0"><Trash2 size={15} /></button>
        </div>
      ))}

      <button onClick={() => persist([...list, { id: uid(), time: '12:00', label: 'Recordatorio', enabled: true, scope: 'all' }])}
        className="flex items-center gap-1.5 text-sm text-emerald-400"><Plus size={16} />Agregar recordatorio</button>
    </Card>
  )
}
