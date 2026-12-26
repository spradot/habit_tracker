import { workoutPlanStore, splitCalendarStore, exerciseLibraryStore } from './storage'
import { today, uid, localDateStr } from './utils'
import type { MuscleGroup, PlannedExercise, WorkoutTemplate } from './types'

const ex = (name: string, targetSets: number, targetReps: number, ...muscleGroups: MuscleGroup[]): PlannedExercise =>
  ({ name, targetSets, targetReps, muscleGroups, isCore: true })

const TEMPLATES: WorkoutTemplate[] = [
  { id: 'sat', name: 'Pecho, hombro, tríceps + abs', isRest: false, exercises: [
    ex('Press de pecho en máquina', 4, 10, 'chest', 'triceps'),
    ex('Press inclinado en máquina o Smith', 3, 10, 'chest', 'shoulders'),
    ex('Pec deck', 3, 12, 'chest'),
    ex('Press de hombro en máquina', 3, 10, 'shoulders', 'triceps'),
    ex('Elevaciones laterales en polea o máquina', 3, 15, 'shoulders'),
    ex('Extensión de tríceps en polea (cuerda)', 3, 12, 'triceps'),
    ex('Fondos asistidos en máquina', 3, 10, 'triceps', 'chest'),
    ex('Crunch en máquina', 3, 15, 'abs'),
    ex('Elevación de rodillas en silla romana', 3, 12, 'abs'),
  ] },
  { id: 'sun', name: 'Espalda, bíceps + abs', isRest: false, exercises: [
    ex('Jalón al pecho', 4, 10, 'back', 'biceps'),
    ex('Remo sentado en máquina o polea', 3, 10, 'back', 'biceps'),
    ex('Remo unilateral en máquina', 3, 10, 'back'),
    ex('Pullover en polea alta', 3, 12, 'back'),
    ex('Face pull', 3, 15, 'shoulders', 'back'),
    ex('Curl de bíceps en máquina o polea', 3, 12, 'biceps'),
    ex('Curl martillo con cuerda', 3, 12, 'biceps'),
    ex('Crunch en polea alta', 3, 15, 'abs'),
    ex('Woodchopper en polea', 3, 12, 'abs'),
    ex('Plancha', 3, 40, 'abs'),
  ] },
  { id: 'circuit', name: 'Circuito corto', isRest: false, exercises: [
    ex('Press de pecho en máquina', 2, 12, 'chest', 'triceps'),
    ex('Jalón al pecho', 2, 12, 'back', 'biceps'),
    ex('Press de hombro en máquina', 2, 12, 'shoulders', 'triceps'),
    ex('Curl en polea', 2, 12, 'biceps'),
    ex('Extensión de tríceps en polea (cuerda)', 2, 12, 'triceps'),
    ex('Crunch en máquina', 2, 15, 'abs'),
  ] },
  { id: 'rest', name: 'Descanso', isRest: true, exercises: [] },
]

const PLAN_ID = 'weekend-split'
const SCHEDULE: Record<number, string> = { 6: 'sat', 0: 'sun', 2: 'circuit', 4: 'circuit' }

/** Loads the weekend split once, makes it active and fills the next 8 weeks of the agenda. */
export function installWeekendSplit() {
  if (workoutPlanStore.getAll().some(p => p.id === PLAN_ID)) return
  workoutPlanStore.add({
    id: PLAN_ID, name: 'Fin de semana + circuito', schedule: SCHEDULE, templates: TEMPLATES,
    floating: false, createdAt: today(), active: true,
  })

  exerciseLibraryStore.seedIfEmpty() // seeding is skipped once the library has entries
  for (const { name, muscleGroups } of TEMPLATES.flatMap(t => t.exercises)) {
    if (!exerciseLibraryStore.findByName(name))
      exerciseLibraryStore.add({ id: uid(), name, muscleGroups, category: 'strength' })
  }

  const calendar = { ...splitCalendarStore.get() }
  for (let i = 0; i < 56; i++) {
    const d = new Date()
    d.setHours(12, 0, 0, 0)
    d.setDate(d.getDate() + i)
    calendar[localDateStr(d)] = SCHEDULE[d.getDay()] ?? 'rest'
  }
  splitCalendarStore.save(calendar)
}
