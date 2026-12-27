import type {
  FoodEntry, ExerciseEntry, ExerciseSet, WeightEntry, StepsEntry, Settings, FoodCacheEntry,
  WeeklyPlan, WorkoutTemplate, BodyMeasurement, SleepEntry, DayScore, Badge, BadgeId, RewardState,
  ExerciseLibraryEntry, HabitDef, HabitLog, JournalEntry, MealPrep, MorningStep, MorningLog,
} from './types'
import { today, last7Days, uid, localDateStr } from './utils'
import { getMuscleGroups, EXERCISE_MUSCLE_MAP } from './exerciseData'
import { supabase } from './supabase'
import { pullTable, pushRows, deleteRows, fetchAll, flush, type Row, type SyncTable } from './sync'

const KEYS = {
  food: 'ht_food',
  exercise: 'ht_exercise',
  weight: 'ht_weight',
  steps: 'ht_steps',
  settings: 'ht_settings',
  foodCache: 'ht_food_cache',
  workoutPlans: 'ht_workout_plans',
  bodyMeasurements: 'ht_body_measurements',
  sleep: 'ht_sleep',
  dayScores: 'ht_day_scores',
  exerciseLibrary: 'ht_exercises_library',
  habits: 'ht_habits',
  habitLogs: 'ht_habit_logs',
  journal: 'ht_journal',
  mealPrep: 'ht_meal_prep',
  splitCalendar: 'ht_split_calendar',
  morningSteps: 'ht_morning_steps',
  morningLogs: 'ht_morning_logs',
  morningPianoMigrated: 'ht_morning_piano_v1',
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function save<T>(key: string, value: T) {
  localStorage.setItem(key, JSON.stringify(value))
}

// ── Synced tables: how each local list maps to its Supabase table ─────────────
const opt = <T>(v: unknown) => (v ?? undefined) as T | undefined

function table<T>(key: string, t: Omit<SyncTable<T>, 'getLocal' | 'saveLocal'>): SyncTable<T> {
  return { ...t, getLocal: () => load<T[]>(key, []), saveLocal: items => save(key, items) }
}

const foodTable = table<FoodEntry>(KEYS.food, {
  table: 'food_entries',
  toRow: e => ({
    id: e.id, date: e.date, time: e.time, name: e.name, calories: e.calories,
    protein: e.protein, carbs: e.carbs, fat: e.fat, serving_size: e.servingSize, barcode: e.barcode ?? null,
  }),
  fromRow: r => ({
    id: r.id, date: r.date, time: r.time, name: r.name, calories: r.calories,
    protein: r.protein, carbs: r.carbs, fat: r.fat, servingSize: r.serving_size, barcode: opt(r.barcode),
  }) as FoodEntry,
})

const exerciseTable = table<ExerciseEntry>(KEYS.exercise, {
  table: 'exercise_entries',
  toRow: e => ({
    id: e.id, date: e.date, name: e.name, category: e.category, sets: e.sets,
    duration_min: e.durationMin ?? null, notes: e.notes ?? null, pr: e.pr ?? false,
    muscle_groups: exerciseLibraryStore.findByName(e.name)?.muscleGroups ?? getMuscleGroups(e.name),
  }),
  fromRow: r => ({
    id: r.id, date: r.date, name: r.name, category: r.category,
    sets: ((r.sets ?? []) as Partial<ExerciseSet>[]).map(x => ({ ...x, reps: x.reps ?? 0, weight: x.weight ?? 0, unit: x.unit ?? 'kg' })),
    durationMin: opt(r.duration_min), notes: opt(r.notes), pr: r.pr ?? false,
  }) as ExerciseEntry,
})

const weightTable = table<WeightEntry>(KEYS.weight, {
  table: 'weight_entries',
  toRow: e => ({ id: e.id, date: e.date, time: e.time, weight: e.weight, notes: e.notes ?? null }),
  fromRow: r => ({ id: r.id, date: r.date, time: r.time, weight: r.weight, notes: opt(r.notes) }) as WeightEntry,
})

const stepsTable = table<StepsEntry>(KEYS.steps, {
  table: 'steps_entries', keyColumn: 'date',
  toRow: e => ({ id: e.id, date: e.date, steps: e.steps, source: e.source ?? 'manual' }),
  fromRow: r => ({ id: r.id, date: r.date, steps: r.steps, source: r.source }) as StepsEntry,
})

const libraryTable = table<ExerciseLibraryEntry>(KEYS.exerciseLibrary, {
  table: 'exercises', matchColumn: 'name',
  toRow: e => ({ id: e.id, name: e.name, muscle_groups: e.muscleGroups, category: e.category }),
  fromRow: r => ({
    id: r.id, name: r.name, muscleGroups: r.muscle_groups ?? [], category: r.category ?? 'strength',
  }) as ExerciseLibraryEntry,
})

const habitTable = table<HabitLog>(KEYS.habitLogs, {
  table: 'habit_logs',
  toRow: l => ({ id: l.id, habit_id: l.habitId, date: l.date, value: l.value }),
  fromRow: r => ({ id: r.id, habitId: r.habit_id, date: r.date, value: r.value }) as HabitLog,
})

const planTable = table<WeeklyPlan>(KEYS.workoutPlans, {
  table: 'workout_plans',
  toRow: p => ({
    id: p.id, name: p.name, schedule: p.schedule, templates: p.templates, floating: p.floating, active: p.active,
  }),
  fromRow: r => ({
    id: r.id, name: r.name, schedule: r.schedule, templates: r.templates,
    floating: r.floating, active: r.active, createdAt: r.created_at ?? '',
  }) as WeeklyPlan,
})

const measurementTable = table<BodyMeasurement>(KEYS.bodyMeasurements, {
  table: 'body_measurements',
  toRow: e => ({
    id: e.id, date: e.date, waist_cm: e.waistCm ?? null, belly_cm: e.bellyCm ?? null,
    chest_cm: e.chestCm ?? null, left_arm_cm: e.leftArmCm ?? null, right_arm_cm: e.rightArmCm ?? null,
    hips_and_buttocks_cm: e.hipsAndButtocksCm ?? null, notes: e.notes ?? null,
  }),
  fromRow: r => ({
    id: r.id, date: r.date, waistCm: opt(r.waist_cm), bellyCm: opt(r.belly_cm), chestCm: opt(r.chest_cm),
    leftArmCm: opt(r.left_arm_cm), rightArmCm: opt(r.right_arm_cm),
    hipsAndButtocksCm: opt(r.hips_and_buttocks_cm), notes: opt(r.notes),
  }) as BodyMeasurement,
})

const sleepTable = table<SleepEntry>(KEYS.sleep, {
  table: 'sleep_entries', keyColumn: 'date',
  toRow: e => ({
    id: e.id, date: e.date, bedtime_iso: e.bedtimeISO, wake_iso: e.wakeISO,
    quality_score: e.qualityScore ?? null, notes: e.notes ?? null,
  }),
  fromRow: r => ({
    id: r.id, date: r.date, bedtimeISO: r.bedtime_iso, wakeISO: r.wake_iso,
    qualityScore: opt(r.quality_score), notes: opt(r.notes),
  }) as SleepEntry,
})

const calendarRow = ([date, templateId]: [string, string]): Row => ({ date, template_id: templateId })
const calendarTable: SyncTable<[string, string]> = {
  table: 'split_calendar', keyColumn: 'date',
  getLocal: () => Object.entries(load<Record<string, string>>(KEYS.splitCalendar, {})),
  saveLocal: items => save(KEYS.splitCalendar, Object.fromEntries(items)),
  toRow: calendarRow,
  fromRow: r => [r.date as string, r.template_id as string],
}

// ── Food ─────────────────────────────────────────────────────────────────────
export const foodStore = {
  getAll: () => load<FoodEntry[]>(KEYS.food, []),
  save: (entries: FoodEntry[]) => save(KEYS.food, entries),

  /** Import from Health Connect: replaces rows with the same id and drops the stale ones. */
  importRows: (rows: FoodEntry[], staleIds: string[]) => {
    const drop = new Set([...rows.map(r => r.id), ...staleIds])
    foodStore.save([...foodStore.getAll().filter(e => !drop.has(e.id)), ...rows])
    deleteRows(foodTable.table, staleIds)
    pushRows(foodTable.table, rows.map(foodTable.toRow))
  },

  /** @deprecated Manual food entry was removed; meals are imported from Fitia via Health Connect. */
  add: (entry: FoodEntry) => {
    const all = foodStore.getAll()
    foodStore.save([...all, entry])
    pushRows(foodTable.table, [foodTable.toRow(entry)])
  },

  remove: (id: string) => {
    foodStore.save(foodStore.getAll().filter(e => e.id !== id))
    deleteRows(foodTable.table, [id])
  },

  forDate: (date: string) => foodStore.getAll().filter(e => e.date === date),

  syncFromRemote: () => pullTable(foodTable),
}

// ── Exercise ──────────────────────────────────────────────────────────────────
export const exerciseStore = {
  getAll: () => load<ExerciseEntry[]>(KEYS.exercise, []),
  save: (entries: ExerciseEntry[]) => save(KEYS.exercise, entries),

  add: (entry: ExerciseEntry) => {
    const all = exerciseStore.getAll()
    exerciseStore.save([...all, entry])
    pushRows(exerciseTable.table, [exerciseTable.toRow(entry)])
  },

  remove: (id: string) => {
    exerciseStore.save(exerciseStore.getAll().filter(e => e.id !== id))
    deleteRows(exerciseTable.table, [id])
  },

  update: (entry: ExerciseEntry) => {
    exerciseStore.save(exerciseStore.getAll().map(e => e.id === entry.id ? entry : e))
    pushRows(exerciseTable.table, [exerciseTable.toRow(entry)])
  },

  forDate: (date: string) => exerciseStore.getAll().filter(e => e.date === date),

  /** Best weight logged; pass the entry being edited as exceptId so it isn't compared with itself. */
  getPR: (name: string, exceptId?: string): number => {
    const entries = exerciseStore.getAll().filter(e => e.name === name && e.id !== exceptId)
    let max = 0
    for (const e of entries) {
      for (const s of e.sets) {
        if (s.weight > max) max = s.weight
      }
    }
    return max
  },

  syncFromRemote: () => pullTable(exerciseTable),
}

// ── Weight ────────────────────────────────────────────────────────────────────
export const weightStore = {
  getAll: () => load<WeightEntry[]>(KEYS.weight, []),
  save: (entries: WeightEntry[]) => save(KEYS.weight, entries),

  add: (entry: WeightEntry) => {
    const all = weightStore.getAll()
    weightStore.save([...all, entry])
    pushRows(weightTable.table, [weightTable.toRow(entry)])
  },

  importRows: (rows: WeightEntry[]) => {
    const ids = new Set(rows.map(r => r.id))
    weightStore.save([...weightStore.getAll().filter(e => !ids.has(e.id)), ...rows])
    pushRows(weightTable.table, rows.map(weightTable.toRow))
  },

  remove: (id: string) => {
    weightStore.save(weightStore.getAll().filter(e => e.id !== id))
    deleteRows(weightTable.table, [id])
  },

  latest: () => {
    const all = weightStore.getAll()
    return all.length ? all[all.length - 1] : null
  },

  syncFromRemote: () => pullTable(weightTable),
}

// ── Steps ─────────────────────────────────────────────────────────────────────
export const stepsStore = {
  getAll: () => load<StepsEntry[]>(KEYS.steps, []),
  save: (entries: StepsEntry[]) => save(KEYS.steps, entries),

  forDate: (date: string) => stepsStore.getAll().find(e => e.date === date) ?? null,

  set: (entry: StepsEntry) => {
    // One entry per day — upsert by date
    const all = stepsStore.getAll().filter(e => e.date !== entry.date)
    stepsStore.save([...all, entry])
    pushRows(stepsTable.table, [stepsTable.toRow(entry)], 'date')
  },

  remove: (date: string) => {
    stepsStore.save(stepsStore.getAll().filter(e => e.date !== date))
    deleteRows(stepsTable.table, [date], 'date')
  },

  syncFromRemote: () => pullTable(stepsTable),
}

// ── Exercise Library ──────────────────────────────────────────────────────────
export const exerciseLibraryStore = {
  getAll: () => load<ExerciseLibraryEntry[]>(KEYS.exerciseLibrary, []),
  save: (entries: ExerciseLibraryEntry[]) => save(KEYS.exerciseLibrary, entries),

  findByName: (name: string): ExerciseLibraryEntry | undefined => {
    const lower = name.toLowerCase()
    return exerciseLibraryStore.getAll().find(e => e.name.toLowerCase() === lower)
  },

  add: (entry: ExerciseLibraryEntry) => {
    exerciseLibraryStore.save([...exerciseLibraryStore.getAll(), entry])
    pushRows(libraryTable.table, [libraryTable.toRow(entry)])
  },

  update: (entry: ExerciseLibraryEntry) => {
    exerciseLibraryStore.save(exerciseLibraryStore.getAll().map(e => e.id === entry.id ? entry : e))
    pushRows(libraryTable.table, [libraryTable.toRow(entry)])
  },

  remove: (id: string) => {
    exerciseLibraryStore.save(exerciseLibraryStore.getAll().filter(e => e.id !== id))
    deleteRows(libraryTable.table, [id])
  },

  seedIfEmpty: () => {
    if (exerciseLibraryStore.getAll().length > 0) return
    const entries: ExerciseLibraryEntry[] = Object.entries(EXERCISE_MUSCLE_MAP).map(([name, muscleGroups]) => ({
      id: uid(),
      name,
      muscleGroups,
      category: (muscleGroups.includes('cardio') ? 'cardio' : 'strength') as ExerciseLibraryEntry['category'],
    }))
    exerciseLibraryStore.save(entries)
    // not uploaded here: the first pull adds only the names the remote is missing
  },

  syncFromRemote: () => pullTable(libraryTable),
}

// ── Sync all on app start ─────────────────────────────────────────────────────
export async function syncAllFromRemote() {
  await flush()
  await Promise.all([
    foodStore.syncFromRemote(),
    exerciseStore.syncFromRemote(),
    weightStore.syncFromRemote(),
    stepsStore.syncFromRemote(),
    workoutPlanStore.syncFromRemote(),
    bodyMeasurementStore.syncFromRemote(),
    sleepStore.syncFromRemote(),
    dayScoreStore.syncFromRemote(),
    exerciseLibraryStore.syncFromRemote(),
    habitStore.syncFromRemote(),
    journalStore.syncFromRemote(),
    mealStore.syncFromRemote(),
    splitCalendarStore.syncFromRemote(),
  ])
  await flush() // rows found only on this device during a first pull
}


// ── Habits ────────────────────────────────────────────────────────────────────
export const DEFAULT_HABITS: HabitDef[] = [
  { id: 'gym', name: 'Gimnasio', description: 'Fuerza 3-4x por semana, el resto cardio suave para sumar pasos',
    icon: 'dumbbell', kind: 'check', target: 1, auto: 'exercise', weeklyTarget: [3, 4], priority: 'high', order: 1 },
  { id: 'lunch_prep', name: 'Almuerzo de mañana listo', description: 'Dejar preparado el almuerzo del día siguiente',
    icon: 'chef', kind: 'check', target: 1, priority: 'high', order: 2 },
  { id: 'piano', name: 'Piano', description: '30 minutos en la mañana (mínimo 5 para mantener la racha)',
    icon: 'music', kind: 'minutes', target: 30, minTarget: 5, unit: 'min', priority: 'high', order: 3 },
  { id: 'journal', name: 'Planificación y diario', description: 'Priorizar tareas y registrar trabajo, proyectos y hábitos',
    icon: 'notebook', kind: 'check', target: 1, auto: 'journal', priority: 'normal', order: 4 },
  { id: 'pushups', name: 'Flexiones', description: '10 al día para seguir fuerza y core',
    icon: 'activity', kind: 'count', target: 10, unit: 'reps', priority: 'normal', order: 5 },
]

export const habitStore = {
  getDefs: (): HabitDef[] => {
    const stored = load<HabitDef[] | null>(KEYS.habits, null)
    if (stored) {
      // pick up `auto` rules added to default habits after the user's copy was first saved
      return stored.filter(h => !h.archived).sort((a, b) => a.order - b.order)
        .map(h => {
          const def = DEFAULT_HABITS.find(d => d.id === h.id)
          return { ...h, auto: h.auto ?? def?.auto, minTarget: h.minTarget ?? def?.minTarget }
        })
    }
    save(KEYS.habits, DEFAULT_HABITS)
    return DEFAULT_HABITS
  },

  getLogs: () => load<HabitLog[]>(KEYS.habitLogs, []),

  valueFor: (habitId: string, date: string): number =>
    habitStore.getLogs().find(l => l.habitId === habitId && l.date === date)?.value ?? 0,

  setValue: (habitId: string, date: string, value: number) => {
    const id = `${habitId}_${date}`
    const rest = habitStore.getLogs().filter(l => l.id !== id)
    const v = Math.max(0, value)
    save(KEYS.habitLogs, v > 0 ? [...rest, { id, habitId, date, value: v }] : rest)
    if (v > 0) pushRows(habitTable.table, [habitTable.toRow({ id, habitId, date, value: v })])
    else deleteRows(habitTable.table, [id])
  },

  isDone: (h: HabitDef, date: string): boolean => {
    if (h.auto === 'exercise' && exerciseStore.forDate(date).length > 0) return true
    if (h.auto === 'journal' && journalStore.hasContent(date)) return true
    return habitStore.valueFor(h.id, date) >= h.target
  },

  /** Day counts for the streak if fully done, or if the minimum version was done. */
  kept: (h: HabitDef, date: string): boolean =>
    habitStore.isDone(h, date) || (h.minTarget != null && habitStore.valueFor(h.id, date) >= h.minTarget),

  /** Consecutive kept days. One missed day is forgiven; two in a row end the streak ("never miss twice"). */
  streak: (h: HabitDef): number => {
    const d = new Date()
    let n = 0
    let misses = 0
    // today still pending doesn't break the streak
    if (!habitStore.kept(h, today())) d.setDate(d.getDate() - 1)
    for (let i = 0; i < 400; i++) {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      if (habitStore.kept(h, key)) { n++; misses = 0 }
      else if (++misses >= 2) break
      d.setDate(d.getDate() - 1)
    }
    return n
  },

  syncFromRemote: () => pullTable(habitTable),
}


// ── Morning routine ───────────────────────────────────────────────────────────
export const DEFAULT_MORNING_STEPS: MorningStep[] = [
  { id: 'weigh', name: 'Pesarse', auto: 'weight' },
  { id: 'piano', name: 'Piano (30 min)', auto: 'habit', habitId: 'piano' },
]

export const morningStore = {
  getSteps: (): MorningStep[] => {
    const stored = load<MorningStep[] | null>(KEYS.morningSteps, null)
    if (!stored) return DEFAULT_MORNING_STEPS
    // one-time: add the piano step to routines saved before it existed
    if (!localStorage.getItem(KEYS.morningPianoMigrated)) {
      localStorage.setItem(KEYS.morningPianoMigrated, '1')
      if (!stored.some(s => s.habitId === 'piano')) {
        const next = [...stored, DEFAULT_MORNING_STEPS[1]]
        save(KEYS.morningSteps, next)
        return next
      }
    }
    return stored
  },
  setSteps: (steps: MorningStep[]) => save(KEYS.morningSteps, steps),

  isDone: (step: MorningStep, date: string): boolean => {
    if (step.auto === 'weight' && weightStore.getAll().some(w => w.date === date)) return true
    if (step.auto === 'habit') {
      const h = habitStore.getDefs().find(d => d.id === step.habitId)
      return h ? habitStore.isDone(h, date) : false
    }
    return load<MorningLog[]>(KEYS.morningLogs, []).find(l => l.date === date)?.done.includes(step.id) ?? false
  },

  toggle: (stepId: string, date: string) => {
    const logs = load<MorningLog[]>(KEYS.morningLogs, [])
    const cur = logs.find(l => l.date === date)?.done ?? []
    const done = cur.includes(stepId) ? cur.filter(id => id !== stepId) : [...cur, stepId]
    save(KEYS.morningLogs, [...logs.filter(l => l.date !== date), { date, done }])
  },
}


// ── Journal (planificación diaria) ────────────────────────────────────────────
const journalRow = (e: JournalEntry) => ({
  date: e.date, priorities: e.priorities, work: e.work, personal: e.personal, updated_at: e.updatedAt,
})

export const journalStore = {
  getAll: () => load<JournalEntry[]>(KEYS.journal, []),

  forDate: (date: string): JournalEntry =>
    journalStore.getAll().find(e => e.date === date) ??
    { date, priorities: [], work: '', personal: '', updatedAt: '' },

  hasContent: (date: string): boolean => {
    const e = journalStore.getAll().find(x => x.date === date)
    return !!e && (e.priorities.some(p => p.text.trim()) || !!e.work.trim() || !!e.personal.trim())
  },

  save: (entry: JournalEntry) => {
    const next = { ...entry, updatedAt: new Date().toISOString() }
    save(KEYS.journal, [...journalStore.getAll().filter(e => e.date !== entry.date), next])
    pushRows('journal_entries', [journalRow(next)], 'date')
  },

  syncFromRemote: async () => {
    const data = await fetchAll('journal_entries', 'date') as any[] | null
    if (!data) return
    const byDate = new Map(journalStore.getAll().map(e => [e.date, e]))
    const remoteAt = new Map(data.map(r => [r.date as string, (r.updated_at ?? '') as string]))
    for (const r of data) {
      const local = byDate.get(r.date)
      if (!local || (r.updated_at ?? '') > local.updatedAt) {
        byDate.set(r.date, {
          date: r.date, priorities: r.priorities ?? [], work: r.work ?? '',
          personal: r.personal ?? '', updatedAt: r.updated_at ?? '',
        })
      }
    }
    const entries = [...byDate.values()]
    save(KEYS.journal, entries)
    // upload whatever is newer on this device
    pushRows('journal_entries', entries.filter(e => e.updatedAt > (remoteAt.get(e.date) ?? '')).map(journalRow), 'date')
  },
}

// ── Meal prep (almuerzos + compras) ───────────────────────────────────────────
const DEFAULT_MEAL_PREP: MealPrep = { lunches: {}, shoppingDow: 6, shopping: [], updatedAt: '' }
const mealRow = (m: MealPrep) => ({ id: 'main', data: m, updated_at: m.updatedAt })

export const mealStore = {
  get: (): MealPrep => ({ ...DEFAULT_MEAL_PREP, ...load<Partial<MealPrep>>(KEYS.mealPrep, {}) }),

  update: (fn: (m: MealPrep) => MealPrep) => {
    const next = { ...fn(mealStore.get()), updatedAt: new Date().toISOString() }
    save(KEYS.mealPrep, next)
    pushRows('meal_prep', [mealRow(next)])
  },

  lunchFor: (date: string): string => mealStore.get().lunches[date]?.trim() ?? '',

  syncFromRemote: async () => {
    const data = await fetchAll('meal_prep', 'id')
    if (!data) return
    const remote = data.find(r => r.id === 'main')?.data as MealPrep | undefined
    const local = mealStore.get()
    if (remote && (remote.updatedAt ?? '') > local.updatedAt) save(KEYS.mealPrep, remote)
    else if (local.updatedAt > (remote?.updatedAt ?? '')) pushRows('meal_prep', [mealRow(local)])
  },
}

// ── Settings ──────────────────────────────────────────────────────────────────
export const DEFAULT_SETTINGS: Settings = {
  goals: { calories: 1800, protein: 120, waterGlasses: 8, steps: 8000 },
  weightUnit: 'kg',
  deepseekApiKey: '',
  notificationsEnabled: false,
  calorieAlertPercent: 80,
}

export const settingsStore = {
  get: (): Settings => load<Settings>(KEYS.settings, DEFAULT_SETTINGS),
  save: (s: Settings) => save(KEYS.settings, s),
}

// ── Workout Plans ─────────────────────────────────────────────────────────────
export const workoutPlanStore = {
  getAll: () => load<WeeklyPlan[]>(KEYS.workoutPlans, []),
  save: (plans: WeeklyPlan[]) => save(KEYS.workoutPlans, plans),

  getActive: (): WeeklyPlan | null =>
    workoutPlanStore.getAll().find(p => p.active) ?? null,

  add: (plan: WeeklyPlan) => {
    workoutPlanStore.save([...workoutPlanStore.getAll(), plan])
    pushRows(planTable.table, [planTable.toRow(plan)])
    if (plan.active) workoutPlanStore.setActive(plan.id)
  },

  setActive: (id: string) => {
    const before = workoutPlanStore.getAll()
    const after = before.map(p => p.active === (p.id === id) ? p : { ...p, active: p.id === id })
    workoutPlanStore.save(after)
    pushRows(planTable.table, after.filter((p, i) => p !== before[i]).map(planTable.toRow))
  },

  remove: (id: string) => {
    workoutPlanStore.save(workoutPlanStore.getAll().filter(p => p.id !== id))
    deleteRows(planTable.table, [id])
  },

  getTemplateForDay: (dow: number): WorkoutTemplate | null => {
    const plan = workoutPlanStore.getActive()
    if (!plan || plan.floating) return null
    const templateId = plan.schedule[dow]
    return plan.templates.find(t => t.id === templateId) ?? null
  },

  matchTemplate: (exerciseNames: string[]): WorkoutTemplate | null => {
    const plan = workoutPlanStore.getActive()
    if (!plan) return null
    const logged = new Set(exerciseNames.map(n => n.toLowerCase()))
    let best: WorkoutTemplate | null = null
    let bestScore = 0
    for (const tmpl of plan.templates) {
      if (tmpl.isRest) continue
      const score = tmpl.exercises.filter(e => logged.has(e.name.toLowerCase())).length
      if (score > bestScore) { bestScore = score; best = tmpl }
    }
    return bestScore >= 2 ? best : null
  },

  syncFromRemote: async () => {
    const wasActive = workoutPlanStore.getActive()?.id
    if (!await pullTable(planTable)) return false
    // two devices may each have activated a plan: the one in use here wins
    const active = workoutPlanStore.getAll().filter(p => p.active)
    if (active.length > 1) workoutPlanStore.setActive((active.find(p => p.id === wasActive) ?? active[0]).id)
    return true
  },
}

// ── Split calendar ───────────────────────────────────────────────
/** date (YYYY-MM-DD) -> WorkoutTemplate.id or 'rest' */
export const splitCalendarStore = {
  get: () => load<Record<string, string>>(KEYS.splitCalendar, {}),
  save: (calendar: Record<string, string>) => {
    const before = splitCalendarStore.get()
    save(KEYS.splitCalendar, calendar)
    pushRows(calendarTable.table, Object.entries(calendar).filter(([d, id]) => before[d] !== id).map(calendarRow), 'date')
  },

  syncFromRemote: () => pullTable(calendarTable),
}

// ── Body Measurements ─────────────────────────────────────────────────────────
export const bodyMeasurementStore = {
  getAll: () => load<BodyMeasurement[]>(KEYS.bodyMeasurements, []),
  save: (entries: BodyMeasurement[]) => save(KEYS.bodyMeasurements, entries),

  add: (e: BodyMeasurement) => {
    bodyMeasurementStore.save([...bodyMeasurementStore.getAll(), e])
    pushRows(measurementTable.table, [measurementTable.toRow(e)])
  },

  remove: (id: string) => {
    bodyMeasurementStore.save(bodyMeasurementStore.getAll().filter(e => e.id !== id))
    deleteRows(measurementTable.table, [id])
  },

  latest: (): BodyMeasurement | null => {
    const all = bodyMeasurementStore.getAll().sort((a, b) => a.date.localeCompare(b.date))
    return all.at(-1) ?? null
  },
  first: (): BodyMeasurement | null => {
    const all = bodyMeasurementStore.getAll().sort((a, b) => a.date.localeCompare(b.date))
    return all[0] ?? null
  },

  syncFromRemote: () => pullTable(measurementTable),
}

// ── Sleep ─────────────────────────────────────────────────────────────────────
export const sleepStore = {
  getAll: () => load<SleepEntry[]>(KEYS.sleep, []),
  save: (entries: SleepEntry[]) => save(KEYS.sleep, entries),
  forDate: (date: string): SleepEntry | null =>
    sleepStore.getAll().find(e => e.date === date) ?? null,

  set: (entry: SleepEntry) => {
    const all = sleepStore.getAll().filter(e => e.date !== entry.date)
    sleepStore.save([...all, entry])
    pushRows(sleepTable.table, [sleepTable.toRow(entry)], 'date')
  },

  remove: (date: string) => {
    sleepStore.save(sleepStore.getAll().filter(e => e.date !== date))
    deleteRows(sleepTable.table, [date], 'date')
  },

  avgDurationHours: (dates: string[]): number => {
    const entries = sleepStore.getAll().filter(e => dates.includes(e.date))
    if (!entries.length) return 0
    const durations = entries.map(e =>
      (new Date(e.wakeISO).getTime() - new Date(e.bedtimeISO).getTime()) / 3_600_000
    )
    return Math.round((durations.reduce((s, d) => s + d, 0) / durations.length) * 10) / 10
  },

  syncFromRemote: () => pullTable(sleepTable),
}

// ── Day Scores / Rewards ──────────────────────────────────────────────────────
// ── Streak helpers ───────────────────────────────────────────────────────────
/** A day is "active" when it earned points from real activity (bonus excluded). */
const isActiveScore = (s: DayScore) => s.points - s.breakdown.streakBonus > 0

function shiftDay(date: string, delta: number): string {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + delta)
  return localDateStr(d)
}

/** Consecutive calendar days immediately before `date` that are active. */
function streakBefore(date: string, active: Set<string>): number {
  let n = 0
  let d = shiftDay(date, -1)
  while (active.has(d) && n < 365) { n++; d = shiftDay(d, -1) }
  return n
}

/**
 * Calories only count toward scoring and averages on days where food looks fully
 * logged (2+ meals and 50% of the goal). Otherwise "did not log" is
 * indistinguishable from "ate little".
 */
export function isFoodDayComplete(foods: { calories: number }[], calorieGoal: number): boolean {
  const total = foods.reduce((s, f) => s + f.calories, 0)
  return foods.length >= 2 && total >= calorieGoal * 0.5
}

export function computeDayScore(
  date: string,
  stepsEntry: { steps: number } | null,
  stepsGoal: number,
  exercises: ExerciseEntry[],
  caloriesLogged: number,
  calorieGoal: number,
  planTemplate: WorkoutTemplate | null,
  streak: number
): DayScore {
  const stepsPoints =
    !stepsEntry ? 0 :
    stepsEntry.steps >= stepsGoal ? 20 :
    stepsEntry.steps >= stepsGoal * 0.5 ? 10 : 5

  const exercisePoints = exercises.length === 0 ? 0 :
    Math.min(10 + (exercises.length - 1) * 5, 30)

  const calRatio = calorieGoal > 0 ? caloriesLogged / calorieGoal : 0
  const caloriePoints =
    caloriesLogged === 0 ? 0 :
    calRatio >= 0.85 && calRatio <= 1.05 ? 20 :
    calRatio >= 0.70 && calRatio <= 1.15 ? 10 : 0

  const prs = exercises.filter(e => e.pr).length
  const prPoints = Math.min(prs * 10, 20)

  let planCompliancePoints = 0
  if (planTemplate && !planTemplate.isRest && exercises.length > 0) {
    const coreExercises = planTemplate.exercises.filter(e => e.isCore !== false)
    const plannedNames = new Set(coreExercises.map(e => e.name.toLowerCase()))
    if (plannedNames.size > 0) {
      const doneNames = new Set(exercises.map(e => e.name.toLowerCase()))
      const completed = [...plannedNames].filter(n => doneNames.has(n)).length
      planCompliancePoints = Math.round((completed / plannedNames.size) * 20)
    }
  }

  // Streak bonus rewards consistency, so it only applies to days that already have
  // real activity. Otherwise the bonus itself would keep the streak alive forever.
  const basePoints = stepsPoints + exercisePoints + caloriePoints + prPoints + planCompliancePoints
  const streakBonus = basePoints > 0 ? Math.min(streak * 10, 30) : 0

  const points = basePoints + streakBonus

  return {
    date,
    points,
    breakdown: { stepsPoints, exercisePoints, caloriePoints, prPoints, planCompliancePoints, streakBonus },
  }
}

function _computeLongestStreak(scores: DayScore[]): number {
  const sorted = [...scores].sort((a, b) => a.date.localeCompare(b.date))
  let longest = 0, current = 0, prev = ''
  for (const s of sorted) {
    if (!isActiveScore(s)) { current = 0; prev = ''; continue }
    current = prev && shiftDay(prev, 1) === s.date ? current + 1 : 1
    prev = s.date
    if (current > longest) longest = current
  }
  return longest
}

function _computeBadges(
  scores: DayScore[],
  exercises: ExerciseEntry[],
  measurements: BodyMeasurement[],
  weights: WeightEntry[]
): Badge[] {
  const badges: Badge[] = []
  const earned = (id: BadgeId, date: string) => badges.push({ id, earnedAt: date })

  if (exercises.length > 0) earned('first_workout', exercises[0].date)
  if (exercises.some(e => e.pr)) earned('first_pr', exercises.find(e => e.pr)!.date)

  // week_warrior: 7 consecutive days with exercisePoints > 0
  const sorted = [...scores].sort((a, b) => a.date.localeCompare(b.date))
  let streak = 0, prevEx = ''
  for (const s of sorted) {
    if (s.breakdown.exercisePoints > 0) {
      streak = prevEx && shiftDay(prevEx, 1) === s.date ? streak + 1 : 1
      prevEx = s.date
      if (streak >= 7) { earned('week_warrior', s.date); break }
    } else { streak = 0; prevEx = '' }
  }

  // calorie_sniper: 7 consecutive days with caloriePoints === 20
  let calStreak = 0, prevCal = ''
  for (const s of sorted) {
    if (s.breakdown.caloriePoints === 20) {
      calStreak = prevCal && shiftDay(prevCal, 1) === s.date ? calStreak + 1 : 1
      prevCal = s.date
      if (calStreak >= 7) { earned('calorie_sniper', s.date); break }
    } else { calStreak = 0; prevCal = '' }
  }

  // step_master: 30 days total at goal
  const stepDays = scores.filter(s => s.breakdown.stepsPoints === 20).length
  if (stepDays >= 30) earned('step_master', scores.filter(s => s.breakdown.stepsPoints === 20)[29].date)

  if (measurements.length > 0) earned('recomp_start', measurements[0].date)

  if (weights.length >= 2) {
    const first = weights[0].weight
    const last = weights[weights.length - 1].weight
    if (first - last >= 5) earned('minus_5kg', weights[weights.length - 1].date)
  }

  return badges
}

export const dayScoreStore = {
  getAll: () => load<DayScore[]>(KEYS.dayScores, []),
  save: (scores: DayScore[]) => save(KEYS.dayScores, scores),

  upsert: (score: DayScore) => {
    const all = dayScoreStore.getAll().filter(s => s.date !== score.date)
    dayScoreStore.save([...all, score])
    supabase?.from('day_scores').upsert({
      date: score.date,
      points: score.points,
      steps_points: score.breakdown.stepsPoints,
      exercise_points: score.breakdown.exercisePoints,
      calorie_points: score.breakdown.caloriePoints,
      pr_points: score.breakdown.prPoints,
      plan_compliance_points: score.breakdown.planCompliancePoints,
      streak_bonus: score.breakdown.streakBonus,
      updated_at: new Date().toISOString(),
    }).then(({ error }) => { if (error) console.warn('Supabase day_scores upsert:', error.message) })
  },

  forDate: (date: string): DayScore | null =>
    dayScoreStore.getAll().find(s => s.date === date) ?? null,

  syncFromRemote: async () => {
    if (!supabase) return
    const { data, error } = await supabase.from('day_scores').select('*').order('date')
    if (error || !data) return
    const scores: DayScore[] = data.map(r => ({
      date: r.date,
      points: r.points,
      breakdown: {
        stepsPoints: r.steps_points,
        exercisePoints: r.exercise_points,
        caloriePoints: r.calorie_points,
        prPoints: r.pr_points,
        planCompliancePoints: r.plan_compliance_points,
        streakBonus: r.streak_bonus,
      },
    }))
    save(KEYS.dayScores, scores)
  },

  computeRewardState: (): RewardState => {
    const scores = dayScoreStore.getAll().sort((a, b) => a.date.localeCompare(b.date))
    const totalPoints = scores.reduce((s, d) => s + d.points, 0)
    const week = last7Days()
    const weekPoints = scores.filter(s => week.includes(s.date)).reduce((s, d) => s + d.points, 0)

    // Current streak: consecutive active calendar days ending today (or yesterday,
    // since today may still be pending).
    const activeDates = new Set(scores.filter(isActiveScore).map(s => s.date))
    const t0 = today()
    const streak = activeDates.has(t0)
      ? streakBefore(t0, activeDates) + 1
      : streakBefore(t0, activeDates)

    const exercises = load<ExerciseEntry[]>(KEYS.exercise, [])
    const measurements = load<BodyMeasurement[]>(KEYS.bodyMeasurements, [])
    const weights = load<WeightEntry[]>(KEYS.weight, [])

    return {
      totalPoints,
      weekPoints,
      currentStreak: streak,
      longestStreak: _computeLongestStreak(scores),
      level: Math.floor(totalPoints / 500) + 1,
      badges: _computeBadges(scores, exercises, measurements, weights),
    }
  },
}

export function backfillScores() {
  const settings = load<Settings>(KEYS.settings, { goals: { calories: 1800, protein: 120, waterGlasses: 8, steps: 8000 }, weightUnit: 'kg', deepseekApiKey: '', notificationsEnabled: false, calorieAlertPercent: 80 })
  const allFood      = load<FoodEntry[]>(KEYS.food, [])
  const allExercise  = load<ExerciseEntry[]>(KEYS.exercise, [])
  const allSteps     = load<StepsEntry[]>(KEYS.steps, [])

  // Collect every date that has any activity
  const dateSet = new Set<string>([
    ...allFood.map(e => e.date),
    ...allExercise.map(e => e.date),
    ...allSteps.map(e => e.date),
  ])
  if (dateSet.size === 0) return

  const dates = [...dateSet].sort()
  const plan = workoutPlanStore.getActive()

  // Walk chronologically, tracking the running streak going into each day
  const activeDates = new Set<string>()
  const newScores: DayScore[] = []

  for (const date of dates) {
    const exercises = allExercise.filter(e => e.date === date)
    const steps     = allSteps.find(e => e.date === date) ?? null
    const foods     = allFood.filter(e => e.date === date)
    const cals      = isFoodDayComplete(foods, settings.goals.calories) ? foods.reduce((s, f) => s + f.calories, 0) : 0

    let template: WorkoutTemplate | null = null
    if (plan) {
      if (plan.floating) {
        template = workoutPlanStore.matchTemplate(exercises.map(e => e.name))
      } else {
        const dow = new Date(date + 'T12:00:00').getDay()
        template = workoutPlanStore.getTemplateForDay(dow)
      }
    }

    const score = computeDayScore(date, steps, settings.goals.steps, exercises, cals, settings.goals.calories, template, streakBefore(date, activeDates))
    newScores.push(score)
    if (isActiveScore(score)) activeDates.add(date)
  }

  // Merge with existing scores (keep any dates not in our activity set)
  // Scores are derived data: drop any for days with no activity (phantom rows).
  save(KEYS.dayScores, newScores)

  // Batch upsert to Supabase
  if (supabase && newScores.length > 0) {
    supabase.from('day_scores').upsert(
      newScores.map(s => ({
        date: s.date,
        points: s.points,
        steps_points: s.breakdown.stepsPoints,
        exercise_points: s.breakdown.exercisePoints,
        calorie_points: s.breakdown.caloriePoints,
        pr_points: s.breakdown.prPoints,
        plan_compliance_points: s.breakdown.planCompliancePoints,
        streak_bonus: s.breakdown.streakBonus,
        updated_at: new Date().toISOString(),
      }))
    ).then(({ error }) => { if (error) console.warn('Supabase backfill upsert:', error.message) })
  }
}

export function refreshTodayScore() {
  const t = today()
  const settings = load<Settings>(KEYS.settings, { goals: { calories: 1800, protein: 120, waterGlasses: 8, steps: 8000 }, weightUnit: 'kg', deepseekApiKey: '', notificationsEnabled: false, calorieAlertPercent: 80 })
  const exercises = load<ExerciseEntry[]>(KEYS.exercise, []).filter(e => e.date === t)
  const steps = load<StepsEntry[]>(KEYS.steps, []).find(e => e.date === t) ?? null
  const foods = load<FoodEntry[]>(KEYS.food, []).filter(e => e.date === t)
  const cals = isFoodDayComplete(foods, settings.goals.calories) ? foods.reduce((s, f) => s + f.calories, 0) : 0

  const plan = workoutPlanStore.getActive()
  let template: WorkoutTemplate | null = null
  if (plan) {
    if (plan.floating) {
      template = workoutPlanStore.matchTemplate(exercises.map(e => e.name))
    } else {
      const dow = new Date().getDay()
      template = workoutPlanStore.getTemplateForDay(dow)
    }
  }

  const streak = streakBefore(t, new Set(dayScoreStore.getAll().filter(isActiveScore).map(s => s.date)))

  const score = computeDayScore(t, steps, settings.goals.steps, exercises, cals, settings.goals.calories, template, streak)
  dayScoreStore.upsert(score)
}

// ── Food API cache ─────────────────────────────────────────────────────────────
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000

export const foodCache = {
  get: (barcode: string): FoodCacheEntry | null => {
    const all = load<Record<string, FoodCacheEntry>>(KEYS.foodCache, {})
    const entry = all[barcode]
    if (!entry) return null
    if (Date.now() - entry.cachedAt > CACHE_TTL) return null
    return entry
  },
  set: (entry: FoodCacheEntry) => {
    const all = load<Record<string, FoodCacheEntry>>(KEYS.foodCache, {})
    all[entry.barcode] = { ...entry, cachedAt: Date.now() }
    save(KEYS.foodCache, all)
  },
}
