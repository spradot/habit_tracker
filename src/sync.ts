import { supabase } from './supabase'

/**
 * Outbox: every remote write is stored in localStorage first and only leaves the
 * queue once Supabase confirms it, so an outage or a paused project loses nothing.
 */
type Row = Record<string, unknown>
interface Op { n: string; table: string; key: string; row: Row | null } // row null = delete

const OUTBOX = 'ht_outbox'
const PAGE = 1000 // Supabase returns at most 1000 rows per request

/** Column that identifies a row in each synced table. */
const KEY_COL: Record<string, string> = {
  food_entries: 'id', exercise_entries: 'id', weight_entries: 'id', body_measurements: 'id',
  workout_plans: 'id', exercises: 'id', habit_logs: 'id', meal_prep: 'id',
  steps_entries: 'date', sleep_entries: 'date', journal_entries: 'date', // one row per day
}
/** Tables with an edit timestamp: an old queued edit must not overwrite a newer remote one. */
const TIMESTAMPED = new Set(['journal_entries', 'meal_prep'])

function readOutbox(): Op[] {
  try { return JSON.parse(localStorage.getItem(OUTBOX) ?? '[]') as Op[] } catch { return [] }
}
const writeOutbox = (ops: Op[]) => localStorage.setItem(OUTBOX, JSON.stringify(ops))

/** Changes still waiting to reach Supabase. */
export const pendingCount = () => readOutbox().length

// Keys written during this session, to protect them from a download already in progress.
let seq = 0
const touchedAt = new Map<string, number>()

function enqueue(table: string, items: { key: string; row: Row | null }[], delayMs: number) {
  if (!supabase || !items.length) return
  const keys = new Set(items.map(i => i.key))
  for (const k of keys) touchedAt.set(`${table}|${k}`, ++seq)
  writeOutbox([
    ...readOutbox().filter(o => !(o.table === table && keys.has(o.key))), // latest change wins
    ...items.map(i => ({ n: `${Date.now()}-${Math.random()}`, table, ...i })),
  ])
  scheduleFlush(delayMs)
}

export const pushRows = (table: string, rows: Row[], delayMs = 0) =>
  enqueue(table, rows.map(row => ({ key: String(row[KEY_COL[table]]), row })), delayMs)

export const pushDeletes = (table: string, keys: string[]) =>
  enqueue(table, keys.map(key => ({ key, row: null })), 0)

let timer: ReturnType<typeof setTimeout> | undefined
function scheduleFlush(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => { flushOutbox().catch(console.warn) }, ms)
}

type Result = 'ok' | 'rejected' | 'offline'

async function send(ops: Op[]): Promise<Result> {
  const { table, row } = ops[0]
  const col = KEY_COL[table]
  if (row && TIMESTAMPED.has(table)) {
    const { data, error, status } = await supabase!.from(table).select('updated_at').eq(col, ops[0].key).maybeSingle()
    if (error) return classify(status)
    if (data && String(data.updated_at ?? '') > String(row.updated_at ?? '')) return 'ok' // remote is newer: drop ours
  }
  const { error, status } = row
    ? await supabase!.from(table).upsert(ops.map(o => o.row as Row), { onConflict: col })
    : await supabase!.from(table).delete().in(col, ops.map(o => o.key))
  if (!error) return 'ok'
  console.warn(`Supabase ${table}:`, error.message)
  return classify(status)
}

/** 4xx about the row itself = rejected; anything else = service unavailable, try later. */
const classify = (status: number): Result =>
  status >= 400 && status < 500 && ![401, 403, 408, 429].includes(status) ? 'rejected' : 'offline'

async function runFlush() {
  const tried = new Set<string>()
  for (;;) {
    const queue = readOutbox().filter(o => !tried.has(o.n))
    if (!queue.length) return
    // consecutive changes of the same kind travel together
    const first = queue[0]
    let size = 1
    if (!TIMESTAMPED.has(first.table)) {
      while (size < 200 && queue[size]?.table === first.table && !queue[size].row === !first.row) size++
    }
    const batch = queue.slice(0, size)
    let result = await send(batch)
    const done = new Set<string>()
    if (result === 'ok') batch.forEach(o => done.add(o.n))
    else if (result === 'rejected' && batch.length > 1) {
      // one bad row must not hold back the rest
      for (const op of batch) {
        result = await send([op])
        if (result === 'ok') done.add(op.n)
        if (result === 'offline') break
      }
    }
    batch.forEach(o => tried.add(o.n))
    // re-read: a newer change to the same row has another `n` and stays queued
    writeOutbox(readOutbox().filter(o => !done.has(o.n)))
    if (result === 'offline') return
  }
}

let flushing: Promise<void> | null = null
export function flushOutbox(): Promise<void> {
  if (!supabase) return Promise.resolve()
  flushing ??= runFlush().finally(() => { flushing = null })
  return flushing
}

/** All rows of a table, or null if Supabase is unavailable. */
export async function fetchAll(table: string): Promise<Row[] | null> {
  if (!supabase) return null
  const out: Row[] = []
  for (;;) {
    const { data, error } = await supabase.from(table).select('*').order(KEY_COL[table]).range(out.length, out.length + PAGE - 1)
    if (error || !data) return null
    out.push(...(data as Row[]))
    if (data.length < PAGE) return out
  }
}

const pendingKeys = (table: string) => readOutbox().filter(o => o.table === table).map(o => o.key)

/**
 * Remote rows merged with local changes that have not been confirmed yet.
 * Returns null when local data must be left as it is.
 */
export async function pullMerged<L>(table: string, opts: {
  local: () => L[]
  keyOf: (l: L) => string
  fromRow: (r: any) => L
  toRow: (l: L) => Row
}): Promise<L[] | null> {
  await flushOutbox()
  const since = seq
  const pendingBefore = pendingKeys(table)
  const rows = await fetchAll(table)
  if (!rows) return null

  const local = opts.local()
  if (!rows.length && local.length) {
    // New or emptied database: never wipe the local history, upload it instead.
    const queued = new Set(pendingKeys(table))
    pushRows(table, local.filter(l => !queued.has(opts.keyOf(l))).map(opts.toRow))
    return null
  }

  const mine = new Set([...pendingBefore, ...pendingKeys(table)])
  for (const [k, n] of touchedAt) {
    const [t, key] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)]
    if (t === table && n > since) mine.add(key)
  }
  return [
    ...rows.filter(r => !mine.has(String(r[KEY_COL[table]]))).map(opts.fromRow),
    ...local.filter(l => mine.has(opts.keyOf(l))),
  ]
}

if (typeof window !== 'undefined' && supabase) {
  const retry = () => { if (pendingCount()) flushOutbox().catch(console.warn) }
  window.addEventListener('online', retry)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retry() })
}
