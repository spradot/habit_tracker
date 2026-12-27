import type { ExerciseSet } from './types'

export interface ParsedExercise { name: string; target: string; sets: ExerciseSet[] }

const num = (s: string) => Number(s.replace(',', '.'))

/**
 * One exercise per line, either a plan ("Name 4x10 @16") or done sets
 * ("Name: 10x16 RIR2, 9x16 RIR1", reps x weight). Other lines are ignored.
 */
export function parseRoutine(text: string): ParsedExercise[] {
  return text.split('\n').flatMap(raw => {
    const line = raw.trim().replace(/^([-*•]|\d+[.)])\s+/, '')

    const done = line.match(/^(.+?):\s*(?:S\d+:\s*)?(\d+\s*(?:reps\s*)?[x×].*)$/i)
    if (done && /kg|RIR|reps|[x×].*[,|]\s*(?:S\d+:\s*)?\d+\s*(?:reps\s*)?[x×]/i.test(done[2])) {
      const sets = [...done[2].matchAll(/(\d+)\s*(?:reps\s*)?[x×]\s*(\d+(?:[.,]\d+)?)\s*(?:kg)?(?:\s*RIR\s*(\d+))?/gi)]
        .map(m => ({ reps: num(m[1]), weight: num(m[2]), unit: 'kg' as const, rir: m[3] ? num(m[3]) : undefined }))
      return [{ name: done[1], target: `${sets.length} series`, sets }]
    }

    const plan = line.match(/^(.+?)[:\s]\s*(\d+)\s*[x×]\s*(\d+)(?:\s*[-–]\s*\d+)?(?:\s*@\s*([\d.,]+))?/)
    if (!plan) return []
    const [, name, count, reps, weight] = plan
    return [{
      name: name.trim(), target: `${count} × ${reps}`,
      sets: Array.from({ length: Math.min(num(count), 10) }, () => ({ reps: 0, weight: weight ? num(weight) : 0, unit: 'kg' as const })),
    }]
  })
}
