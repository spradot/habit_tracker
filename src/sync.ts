import { supabase } from './supabase'

/**
 * Offline-safe sync. Every write goes to a persistent outbox and is retried until Supabase
 * accepts it. A pull takes the remote rows and re-applies the pending writes on top, so nothing
 * logged on this device is lost. The first pull of each table also uploads local rows that the
 * remote does not have yet (data created before this device was connected).
 */

export type Row = Record<string, unknown>
type KeyColumn = 'id' | 'date'

interface Op { seq: string; table: string; keyColumn: KeyColumn; key: string; row: Row | null } // row null = delete

const OUTBOX_KEY = 'ht_outbox'
const PULLED_KEY = 'ht_sync_pulled'
const PAGE = 1000
const BATCH = 200
/** Tables with an edit timestamp: an old queued edit must not overwrite a newer remote one. */
const TIMESTAMPED = new Set(['journal_entries', 'meal_prep'])
export const SYNC_EVENT = 'ht-sync'

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback
  } catch {
    return fallback
  }
}
const readOutbox = () => read<Op[]>(OUTBOX_KEY, [])
const writeOutbox = (ops: Op[]) => localStorage.setItem(OUTBOX_KEY, JSON.stringify(ops))

/** Last error per table, shown in Settings. */
export const syncErrors: Record<string, string> = {}
export const pendingCount = () => readOutbox().length

/** Forget what was synced; the next connection starts with a first pull again. */
export function resetSyncState() {
  localStorage.removeItem(OUTBOX_KEY)
  localStorage.removeItem(PULLED_KEY)
}

let seq = 0
let timer: ReturnType<typeof setTimeout> | undefined
let allowed = false
/** Writes still queue while sync is off; they are sent once the owner signs in. */
export const setSyncAllowed = (value: boolean) => { allowed = value }
let muted = false
/** For default data on a new device: the first pull uploads only what the remote is missing. */
export function withoutPush(fn: () => void) {
  muted = true
  try { fn() } finally { muted = false }
}
let flushing: Promise<void> | null = null
let accepted: { op: Op; at: number }[] = []

function enqueue(table: string, keyColumn: KeyColumn, entries: { key: string; row: Row | null }[]) {
  if (!supabase || muted || !entries.length) return
  const keys = new Set(entries.map(e => e.key))
  const ops = entries.map(e => ({ seq: `${Date.now()}-${seq++}`, table, keyColumn, ...e }))
  writeOutbox([...readOutbox().filter(o => o.table !== table || !keys.has(o.key)), ...ops])
  clearTimeout(timer)
  timer = setTimeout(() => { void flush() }, 500)
}

export const pushRows = (table: string, rows: Row[], keyColumn: KeyColumn = 'id') =>
  enqueue(table, keyColumn, rows.map(row => ({ key: String(row[keyColumn]), row })))

export const deleteRows = (table: string, keys: string[], keyColumn: KeyColumn = 'id') =>
  enqueue(table, keyColumn, keys.map(key => ({ key, row: null })))

async function send(ops: Op[]): Promise<boolean> {
  const { table, keyColumn, row } = ops[0]
  let current = ops
  if (row && TIMESTAMPED.has(table)) {
    const { data, error } = await supabase!.from(table).select(`${keyColumn}, updated_at`).in(keyColumn, ops.map(o => o.key))
    if (error) {
      syncErrors[table] = error.message
      return false
    }
    const remoteAt = new Map((data as unknown as Row[]).map(r => [String(r[keyColumn]), String(r.updated_at ?? '')]))
    current = ops.filter(o => (remoteAt.get(o.key) ?? '') <= String(o.row!.updated_at ?? ''))
  }
  const { error } = !current.length ? { error: null } : row
    ? await supabase!.from(table).upsert(current.map(o => o.row as Row), { onConflict: keyColumn })
    : await supabase!.from(table).delete().in(keyColumn, ops.map(o => o.key))
  if (error) {
    syncErrors[table] = error.message
    return false
  }
  // Drop only what was sent: a newer write for the same key has another seq and stays queued.
  const sent = new Set(ops.map(o => o.seq))
  writeOutbox(readOutbox().filter(o => !sent.has(o.seq)))
  accepted.push(...current.map(op => ({ op, at: Date.now() })))
  return true
}

async function flushOnce() {
  const groups = new Map<string, Op[]>()
  for (const op of readOutbox()) {
    const id = `${op.table}|${op.row ? 'upsert' : 'delete'}`
    groups.set(id, [...(groups.get(id) ?? []), op])
  }
  await Promise.all([...groups.values()].map(async ops => {
    for (let i = 0; i < ops.length; i += BATCH) {
      const batch = ops.slice(i, i + BATCH)
      // One bad row must not block the rest of its batch.
      if (!await send(batch) && batch.length > 1 && navigator.onLine) {
        for (const op of batch) await send([op])
      }
    }
  }))
}

export function flush(): Promise<void> {
  if (!supabase || !allowed) return Promise.resolve()
  flushing ??= flushOnce().finally(() => { flushing = null })
  return flushing
}

/** All rows of a table, or null if they could not be read. */
export async function fetchAll(table: string, keyColumn: KeyColumn): Promise<Row[] | null> {
  if (!supabase || !allowed) return null
  delete syncErrors[table]
  const rows: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!.from(table).select('*').order(keyColumn).range(from, from + PAGE - 1)
    if (error || !data) {
      syncErrors[table] = error?.message ?? 'Sin respuesta'
      return null
    }
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

export interface SyncTable<T> {
  table: string
  keyColumn?: KeyColumn
  /** Column that identifies "the same thing" on the first pull, when ids differ per device. */
  matchColumn?: string
  getLocal: () => T[]
  saveLocal: (items: T[]) => void
  toRow: (item: T) => Row
  fromRow: (row: Row) => T
}

const sortKey = (r: Row) => `${r.date ?? r.name ?? ''} ${r.time ?? ''}`

/** Returns false when the table could not be read; local data is then left untouched. */
export async function pullTable<T>(t: SyncTable<T>): Promise<boolean> {
  if (!supabase || !allowed) return false
  const keyColumn = t.keyColumn ?? 'id'
  const startedAt = Date.now()
  const remote = await fetchAll(t.table, keyColumn)
  if (!remote) return false

  const pulled = read<string[]>(PULLED_KEY, [])
  // An empty table is treated as a new or emptied database: upload the local history, never wipe it.
  if (!pulled.includes(t.table) || !remote.length) {
    const match = t.matchColumn ?? keyColumn
    const known = new Set(remote.map(r => r[match]))
    pushRows(t.table, t.getLocal().map(t.toRow).filter(r => !known.has(r[match])), keyColumn)
    localStorage.setItem(PULLED_KEY, JSON.stringify([...new Set([...read<string[]>(PULLED_KEY, []), t.table])]))
  }

  // Writes accepted while the request was in flight may be missing from the response.
  accepted = accepted.filter(a => a.at > Date.now() - 120_000)
  const overlay = [...accepted.filter(a => a.at >= startedAt).map(a => a.op), ...readOutbox()].filter(o => o.table === t.table)
  const merged = new Map(remote.map(r => [String(r[keyColumn]), r]))
  for (const op of overlay) {
    if (op.row) merged.set(op.key, { ...merged.get(op.key), ...op.row })
    else merged.delete(op.key)
  }
  t.saveLocal([...merged.values()].sort((a, b) => sortKey(a).localeCompare(sortKey(b))).map(t.fromRow))
  return true
}
