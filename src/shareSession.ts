import { Share } from '@capacitor/share'
import { exerciseStore } from './storage'
import type { ExerciseEntry, ExerciseSet } from './types'

export function fmtSet(s: ExerciseSet): string {
  if (s.durationSec !== undefined) return `${s.durationSec}s`
  return `${s.reps || '?'} reps x ${s.weight} ${s.unit}${s.rir !== undefined ? ` RIR ${s.rir}` : ''}${(s.drops ?? []).map(d => `, drop ${d.reps || '?'} reps x ${d.weight} (fallo)`).join('')}`
}

function fmtEntry(e: ExerciseEntry): string {
  const detail = e.category === 'cardio'
    ? `${e.durationMin ?? '?'} min`
    : e.sets.map((s, i) => `S${i + 1}: ${fmtSet(s)}`).join(' | ')
  return `- ${e.name}: ${detail}${e.notes ? ` (${e.notes})` : ''}`
}

export function sessionPrompt(date: string, entries: ExerciseEntry[]): string {
  const names = new Set(entries.map(e => e.name))
  const previous = [...names].flatMap(name => {
    const last = exerciseStore.getAll()
      .filter(e => e.name === name && e.date < date)
      .sort((a, b) => a.date.localeCompare(b.date))
      .at(-1)
    return last ? [`${last.date} ${fmtEntry(last)}`] : []
  })
  return [
    'Revisa mi entrenamiento como coach de recomposición corporal: volumen, intensidad (RIR), balance del split y qué ajustar la próxima vez.',
    '',
    `Sesión ${date}:`,
    ...entries.map(fmtEntry),
    ...(previous.length ? ['', 'Vez anterior de cada ejercicio:', ...previous] : []),
  ].join('\n')
}

/** Opens the system share sheet (pick the Claude app); copies to the clipboard if sharing is unavailable. */
export async function shareSession(date: string, entries: ExerciseEntry[]): Promise<string> {
  const text = sessionPrompt(date, entries)
  try {
    await Share.share({ text })
    return ''
  } catch (err) {
    if (err instanceof Error && /cancel|abort/i.test(err.message)) return ''
    try {
      await navigator.clipboard.writeText(text)
      return 'Copiado. Pégalo en un chat de Claude.'
    } catch {
      return 'No se pudo compartir la sesión.'
    }
  }
}
