import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { habitStore, morningStore } from './storage'
import type { HabitDef } from './types'
import { today } from './utils'

export interface Reminder {
  id: string
  time: string                 // HH:MM, 24h
  label: string
  enabled: boolean
  scope: 'morning' | 'piano' | 'all' // morning = morning routine, piano = timed habits only, all = everything pending today
}

const REMINDERS_KEY = 'ht_reminders'
const ACK_KEY = 'ht_reminder_ack'
const SNOOZE_KEY = 'ht_reminder_snooze'
export const SNOOZE_HOURS = 2 // long enough not to interrupt a gym session
const NOTIF_BASE_ID = 1000

export const DEFAULT_REMINDERS: Reminder[] = [
  { id: 'piano', time: '07:30', label: 'Piano · 30 min', enabled: true, scope: 'piano' },
  { id: 'morning', time: '08:00', label: 'Rutina de la mañana', enabled: true, scope: 'morning' },
  { id: 'afternoon', time: '15:00', label: 'Revisa tu registro', enabled: true, scope: 'all' },
  { id: 'night', time: '21:30', label: 'Cierra el día', enabled: true, scope: 'all' },
]

export const reminderStore = {
  get(): Reminder[] {
    try {
      const raw = localStorage.getItem(REMINDERS_KEY)
      return raw ? (JSON.parse(raw) as Reminder[]) : DEFAULT_REMINDERS
    } catch { return DEFAULT_REMINDERS }
  },
  save(list: Reminder[]) { localStorage.setItem(REMINDERS_KEY, JSON.stringify(list)) },

  /** "Más tarde": hides every reminder for a while; nothing is marked as done. */
  snooze() { localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_HOURS * 3_600_000)) },
  clearSnooze() { localStorage.removeItem(SNOOZE_KEY) },
  isSnoozed: () => Date.now() < Number(localStorage.getItem(SNOOZE_KEY) ?? 0),

  /** Reminders already handled today (overlay shown and completed). */
  acked(date: string): string[] {
    try {
      const a = JSON.parse(localStorage.getItem(ACK_KEY) ?? 'null') as { date: string; ids: string[] } | null
      return a && a.date === date ? a.ids : []
    } catch { return [] }
  },
  ack(date: string, ids: string[]) {
    localStorage.setItem(ACK_KEY, JSON.stringify({ date, ids: [...new Set([...reminderStore.acked(date), ...ids])] }))
  },
}

// ── Pending items ─────────────────────────────────────────────────────────────
export interface PendingItem {
  key: string
  label: string
  detail?: string
  high: boolean                // high-priority: candidate for the day's "frog"
  timer?: HabitDef             // minutes habit: must be done with the stopwatch, not by tapping
  isDone: () => boolean
  toggle: () => void
}

export type Scope = Reminder['scope']

/**
 * Items to show for the given reminder scopes. Timed habits count as done once
 * their minimum version is reached, matching what the timer tells the user.
 */
export function itemsFor(scopes: Scope[], date: string): PendingItem[] {
  const all = scopes.includes('all')
  const habits = habitStore.getDefs()
  const items: PendingItem[] = []
  const timed = (h: HabitDef, key: string, label: string, detail?: string): PendingItem => ({
    key, label, detail, high: h.priority === 'high', timer: h,
    isDone: () => h.minTarget != null
      ? habitStore.valueFor(h.id, date) >= h.minTarget || habitStore.isDone(h, date)
      : habitStore.isDone(h, date),
    toggle: () => {},
  })

  if (all || scopes.includes('morning')) {
    for (const s of morningStore.getSteps()) {
      const h = s.auto === 'habit' ? habits.find(d => d.id === s.habitId) : undefined
      items.push(h && h.kind === 'minutes'
        ? timed(h, `m_${s.id}`, s.name, 'Rutina de la mañana')
        : { key: `m_${s.id}`, label: s.name, detail: 'Rutina de la mañana', high: false,
            isDone: () => morningStore.isDone(s, date), toggle: () => morningStore.toggle(s.id, date) })
    }
  }
  if (all) {
    const linked = new Set(morningStore.getSteps().map(s => s.habitId))
    for (const h of habits) {
      if (linked.has(h.id)) continue
      items.push(h.kind === 'minutes'
        ? timed(h, `h_${h.id}`, h.name, `${h.target} ${h.unit ?? 'min'}`)
        : { key: `h_${h.id}`, label: h.name, high: h.priority === 'high',
            detail: h.kind === 'check' ? h.description : `${h.target} ${h.unit ?? ''}`.trim(),
            isDone: () => habitStore.isDone(h, date),
            toggle: () => habitStore.setValue(h.id, date, habitStore.valueFor(h.id, date) >= h.target ? 0 : h.target) })
    }
  } else if (scopes.includes('piano')) {
    for (const h of habits.filter(d => d.kind === 'minutes')) {
      if (items.some(i => i.timer?.id === h.id)) continue
      items.push(timed(h, `h_${h.id}`, h.name, `${h.target} ${h.unit ?? 'min'}`))
    }
  }
  return items
}

/** The first pending high-priority item is the day's "frog". */
export function pickFrog(items: PendingItem[]): string | null {
  return items.find(i => !i.isDone() && i.high)?.key ?? null
}

/** Reminders whose time already passed today and haven't been handled yet. */
export function dueReminders(now = new Date()): Reminder[] {
  if (reminderStore.isSnoozed()) return []
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const acked = reminderStore.acked(today())
  return reminderStore.get().filter(r => r.enabled && r.time <= hhmm && !acked.includes(r.id))
}

// ── Native scheduling (Android APK only) ──────────────────────────────────────
const isNative = () => Capacitor.isNativePlatform()

export async function remindersPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (!isNative()) return 'unsupported'
  const p = await LocalNotifications.checkPermissions()
  return p.display === 'granted' ? 'granted' : 'denied'
}

/** Asks for notification + exact-alarm permission. Returns true if notifications were granted. */
export async function requestRemindersPermission(): Promise<boolean> {
  if (!isNative()) return false
  const p = await LocalNotifications.requestPermissions()
  if (p.display !== 'granted') return false
  try {
    const exact = await LocalNotifications.checkExactNotificationSetting()
    if (exact.exact_alarm !== 'granted') await LocalNotifications.changeExactNotificationSetting()
  } catch { /* exact alarms unavailable: notifications may arrive a few minutes late */ }
  return true
}

export async function scheduleReminders(): Promise<void> {
  if (!isNative()) return
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return
  const pending = await LocalNotifications.getPending()
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications })

  const notifications = reminderStore.get().flatMap((r, i) => {
    if (!r.enabled) return []
    const [hour, minute] = r.time.split(':').map(Number)
    if (Number.isNaN(hour) || Number.isNaN(minute)) return []
    return [{
      id: NOTIF_BASE_ID + i,
      title: r.label,
      body: r.scope === 'piano' ? 'Es la hora del piano. Abre y empieza el cronómetro.' : 'Toca para ver lo que te falta hoy.',
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }]
  })
  if (notifications.length) await LocalNotifications.schedule({ notifications })
}

export function onNotificationTapped(cb: () => void): () => void {
  if (!isNative()) return () => {}
  const handle = LocalNotifications.addListener('localNotificationActionPerformed', cb)
  return () => { handle.then(h => h.remove()) }
}
