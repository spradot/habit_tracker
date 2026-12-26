import { supabase } from './supabase'
import { pushRows, SYNC_EVENT, syncErrors } from './sync'
import { exerciseStore, workoutPlanStore, splitCalendarStore } from './storage'
import { parseRoutine } from './parseRoutine'
import { today, uid } from './utils'
import type { ExerciseSet, WorkoutTemplate } from './types'

export interface GymItem {
  key: string
  name: string
  target: string
  sets: ExerciseSet[]
  savedId?: string
  editing?: boolean // saved, but reopened to correct it or add sets
}
export interface GymDay { templateId: string; items: GymItem[] }

export const isTimed = (name: string) => /plancha|plank/i.test(name)
export const isStarted = (item: GymItem) => !!item.savedId || item.sets.some(s => s.reps || s.durationSec)
export const planTemplates = () => workoutPlanStore.getActive()?.templates.filter(t => !t.isRest) ?? []

const storageKey = (date: string) => `ht_today_${date}`

export function makeItem(name: string, sets: number, reps: number): GymItem {
  const previous = exerciseStore.getAll().filter(e => e.name === name)
    .sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.sets ?? []
  return {
    key: uid(), name, target: `${sets} × ${reps}${isTimed(name) ? ' s' : ''}`,
    sets: Array.from({ length: sets }, (_, i) => ({
      reps: 0, weight: previous[i]?.weight ?? previous.at(-1)?.weight ?? 0, unit: previous[0]?.unit ?? 'kg',
    })),
  }
}

const fromTemplate = (t: WorkoutTemplate | undefined): GymItem[] =>
  t?.exercises.map(e => makeItem(e.name, e.targetSets, e.targetReps)) ?? []

const scheduledFor = (date: string) =>
  splitCalendarStore.get()[date] ?? workoutPlanStore.getActive()?.schedule[new Date(date + 'T12:00:00').getDay()] ?? 'rest'

/** Swaps in another split, keeping everything already started. */
export function withTemplate(day: GymDay, templateId: string): GymDay {
  const kept = day.items.filter(isStarted)
  const names = new Set(kept.map(it => it.name))
  return {
    templateId,
    items: [...kept, ...fromTemplate(planTemplates().find(t => t.id === templateId)).filter(it => !names.has(it.name))],
  }
}

export function loadDay(date: string): GymDay {
  const scheduled = scheduledFor(date)
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey(date)) ?? 'null') as GymDay | null
    // the agenda may have been changed from Claude since the day was opened
    if (stored) return stored.templateId === scheduled ? stored : withTemplate(stored, scheduled)
  } catch { /* fall through to a fresh day */ }
  return withTemplate({ templateId: scheduled, items: [] }, scheduled)
}

export function saveDay(date: string, day: GymDay) {
  const json = JSON.stringify(day)
  if (localStorage.getItem(storageKey(date)) === json) return
  localStorage.setItem(storageKey(date), json)
  uploadDay(date, day)
}

function uploadDay(date: string, day: GymDay) {
  pushRows('gym_days', [{ date, template_id: day.templateId, items: day.items, updated_at: new Date().toISOString() }], 'date')
}

/** Uploads the day as it was before this device connected; a day never opened here is not sent. */
export function uploadToday() {
  const date = today()
  if (localStorage.getItem(storageKey(date))) uploadDay(date, loadDay(date))
}

/** 'replace' swaps the exercises not started yet; 'add' appends to the day. Null if no line was understood. */
export function withRoutine(day: GymDay, text: string, mode: 'replace' | 'add'): GymDay | null {
  const parsed = parseRoutine(text)
  if (!parsed.length) return null
  const kept = mode === 'add' ? day.items : day.items.filter(isStarted)
  const keptNames = new Set(kept.map(it => it.name.toLowerCase()))
  return {
    ...day,
    items: [
      ...kept,
      ...parsed.filter(p => !keptNames.has(p.name.toLowerCase()))
        .map(p => ({ key: uid(), name: p.name, target: p.target, sets: p.sets })),
    ],
  }
}

const APPLIED_KEY = 'ht_gym_commands_applied'

/** Applies the routine changes that Claude left in gym_commands for today. */
export async function pullGymCommands() {
  if (!supabase) return
  const date = today()
  const { data, error } = await supabase.from('gym_commands').select('*')
    .eq('date', date).is('applied_at', null).order('created_at')
  if (error || !data) {
    syncErrors.gym_commands = error?.message ?? 'Sin respuesta'
    return
  }
  delete syncErrors.gym_commands
  const applied: string[] = JSON.parse(localStorage.getItem(APPLIED_KEY) ?? '[]')
  for (const command of data) {
    if (applied.includes(command.id)) continue
    const next = withRoutine(loadDay(date), command.routine, command.mode === 'add' ? 'add' : 'replace')
    if (next) saveDay(date, next)
    applied.push(command.id)
    pushRows('gym_commands', [{
      ...command, applied_at: new Date().toISOString(), result: next ? 'ok' : 'no se reconoció ningún ejercicio',
    }])
  }
  localStorage.setItem(APPLIED_KEY, JSON.stringify(applied.slice(-100)))
}

export const notifySynced = () => window.dispatchEvent(new Event(SYNC_EVENT))
