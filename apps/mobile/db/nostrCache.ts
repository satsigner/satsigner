import * as nostrKinds from 'nostr-tools/kinds'
import type {
  NitroSQLiteConnection,
  SQLiteValue
} from 'react-native-nitro-sqlite'

import {
  NOSTR_EVENT_CACHE_MAX_ROWS,
  NOSTR_EVENT_CACHE_MAX_AGE,
  NOSTR_EVENT_ID_RE,
  NOSTR_PROCESSED_EVENTS_QUERY_CHUNK,
  NOSTR_PROFILE_CACHE_MAX_AGE_SECS
} from '@/constants/nostr'
import type { NostrKind0Profile } from '@/types/models/Nostr'
import { chunk, isStringArray } from '@/utils/array'
import { nowInSeconds } from '@/utils/time'

import { getDb, runTransaction } from './connection'

/**
 * Returns the DB connection or null if the native module isn't ready yet.
 * All cache functions are non-critical — callers fall back to relay fetches.
 */
function safeGetDb(): NitroSQLiteConnection | null {
  try {
    return getDb()
  } catch {
    return null
  }
}

export type CachedEvent = {
  event_id: string
  kind: number
  pubkey: string
  content: string
  tags: string[][]
  created_at: number
  is_own: number
}

export type CachedProfile = NostrKind0Profile & {
  pubkey: string
  event_id?: string
  created_at: number
  cached_at: number
}

type CacheCounts = {
  feedNotes: number
  ownNotes: number
  ownZaps: number
  profiles: number
  zapReceipts: number
}

export type CacheCategory =
  | 'ownNotes'
  | 'ownZaps'
  | 'feedNotes'
  | 'zapReceipts'
  | 'profiles'

type CachedEventRow = {
  event_id: string
  kind: number
  pubkey: string
  content: string
  tags_json: string
  created_at: number
  cached_at: number
  is_own: number
}

type CachedProfileRow = {
  pubkey: string
  display_name: string | null
  about: string | null
  picture: string | null
  banner: string | null
  nip05: string | null
  lud16: string | null
  event_id: string | null
  created_at: number
  cached_at: number
}

type CacheableEvent = {
  id: string
  kind: number
  pubkey: string
  content: string
  tags: string[][]
  created_at: number
}

type CountRow = { cnt: number }

type NewestTimestampRow = { max_ts: number | null }

function parseTagsJson(raw: unknown): string[][] {
  if (typeof raw !== 'string') {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isStringArray) : []
  } catch {
    return []
  }
}

function rowToCachedEvent(row: CachedEventRow): CachedEvent {
  return {
    content: row.content,
    created_at: row.created_at,
    event_id: row.event_id,
    is_own: row.is_own,
    kind: row.kind,
    pubkey: row.pubkey,
    tags: parseTagsJson(row.tags_json)
  }
}

/** Runs a `SELECT COUNT(*) as cnt` query, reading a missing row as 0. */
function countRows(
  db: NitroSQLiteConnection,
  sql: string,
  params: SQLiteValue[] = []
): number {
  return db.execute<CountRow>(sql, params).rows.item(0)?.cnt ?? 0
}

/** Zap receipts are signed by the LNURL server; the zapped pubkey is the p tag. */
function getZapTargetPubkey(event: CacheableEvent): string | null {
  if (event.kind !== nostrKinds.Zap) {
    return null
  }
  const pTag = event.tags.find((tag) => tag[0] === 'p' && tag[1])
  return pTag?.[1]?.toLowerCase() ?? null
}

export function cacheEvents(
  events: CacheableEvent[],
  ownPubkeys: string[]
): void {
  if (events.length === 0) {
    return
  }
  const db = safeGetDb()
  if (!db) {
    return
  }
  const ownSet = new Set(ownPubkeys.map((pk) => pk.toLowerCase()))
  const now = nowInSeconds()

  try {
    runTransaction(() => {
      for (const e of events) {
        const targetPubkey = getZapTargetPubkey(e)
        const ownerPubkey = targetPubkey ?? e.pubkey.toLowerCase()
        const isOwn = ownSet.has(ownerPubkey) ? 1 : 0
        db.execute(
          `INSERT OR REPLACE INTO nostr_event_cache
           (event_id, kind, pubkey, content, tags_json, created_at, cached_at, is_own, target_pubkey)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            e.id,
            e.kind,
            e.pubkey,
            e.content,
            JSON.stringify(e.tags),
            e.created_at,
            now,
            isOwn,
            targetPubkey
          ]
        )
      }
    })
  } catch {
    // DB not ready — writes are best-effort
  }
}

export function getCachedNotes(
  pubkey: string,
  limit: number,
  until?: number
): CachedEvent[] {
  const db = safeGetDb()
  if (!db) {
    return []
  }
  try {
    const pk = pubkey.toLowerCase()
    const sql = until
      ? `SELECT * FROM nostr_event_cache
         WHERE kind = 1 AND pubkey = ? AND created_at < ?
         ORDER BY created_at DESC LIMIT ?`
      : `SELECT * FROM nostr_event_cache
         WHERE kind = 1 AND pubkey = ?
         ORDER BY created_at DESC LIMIT ?`
    const params = until ? [pk, until, limit] : [pk, limit]
    const { rows } = db.execute<CachedEventRow>(sql, params)
    return rows._array.map((r) => rowToCachedEvent(r))
  } catch {
    return []
  }
}

export function getCachedEvent(eventId: string): CachedEvent | null {
  const db = safeGetDb()
  if (!db) {
    return null
  }
  try {
    const row = db
      .execute<CachedEventRow>(
        'SELECT * FROM nostr_event_cache WHERE event_id = ? LIMIT 1',
        [eventId]
      )
      .rows.item(0)
    if (!row) {
      return null
    }
    return rowToCachedEvent(row)
  } catch {
    return null
  }
}

export function getCachedNotesByAuthors(
  authors: string[],
  kinds: number[],
  limit: number,
  until?: number
): CachedEvent[] {
  const db = safeGetDb()
  if (!db || authors.length === 0 || kinds.length === 0) {
    return []
  }
  try {
    const authorList = authors.map((pk) => pk.toLowerCase())
    const authorPlaceholders = authorList.map(() => '?').join(',')
    const kindPlaceholders = kinds.map(() => '?').join(',')
    const untilClause = until ? 'AND created_at < ?' : ''
    const sql = `SELECT * FROM nostr_event_cache
       WHERE kind IN (${kindPlaceholders})
       AND pubkey IN (${authorPlaceholders}) ${untilClause}
       ORDER BY created_at DESC LIMIT ?`
    const params: SQLiteValue[] = [
      ...kinds,
      ...authorList,
      ...(until ? [until] : []),
      limit
    ]
    const { rows } = db.execute<CachedEventRow>(sql, params)
    return rows._array.map((r) => rowToCachedEvent(r))
  } catch {
    return []
  }
}

export function getCachedEvents(eventIds: string[]): CachedEvent[] {
  const db = safeGetDb()
  if (!db || eventIds.length === 0) {
    return []
  }
  try {
    return chunk(eventIds, NOSTR_PROCESSED_EVENTS_QUERY_CHUNK).flatMap(
      (ids) => {
        const placeholders = ids.map(() => '?').join(',')
        const { rows } = db.execute<CachedEventRow>(
          `SELECT * FROM nostr_event_cache
           WHERE event_id IN (${placeholders}) LIMIT ?`,
          [...ids, ids.length]
        )
        return rows._array.map((r) => rowToCachedEvent(r))
      }
    )
  } catch {
    return []
  }
}

/** NIP-09: only the author may delete, so deletions are scoped to them. */
export function deleteCachedEventsByAuthor(
  eventIds: string[],
  authorPubkey: string
): void {
  const db = safeGetDb()
  if (!db || eventIds.length === 0) {
    return
  }
  try {
    for (const ids of chunk(eventIds, NOSTR_PROCESSED_EVENTS_QUERY_CHUNK)) {
      const placeholders = ids.map(() => '?').join(',')
      db.execute(
        `DELETE FROM nostr_event_cache
         WHERE pubkey = ? AND event_id IN (${placeholders})`,
        [authorPubkey.toLowerCase(), ...ids]
      )
    }
  } catch {
    // DB not ready — deletes are best-effort
  }
}

export function getCachedZapReceipts(
  eventIdHex: string,
  limit: number
): CachedEvent[] {
  const db = safeGetDb()
  if (!db || !NOSTR_EVENT_ID_RE.test(eventIdHex)) {
    return []
  }
  try {
    const { rows } = db.execute<CachedEventRow>(
      `SELECT * FROM nostr_event_cache
       WHERE kind = ? AND tags_json LIKE ?
       ORDER BY created_at DESC LIMIT ?`,
      [nostrKinds.Zap, `%["e","${eventIdHex}"%`, limit]
    )
    return rows._array
      .map(rowToCachedEvent)
      .filter((e) =>
        e.tags.some((tag) => tag[0] === 'e' && tag[1] === eventIdHex)
      )
  } catch {
    return []
  }
}

export function getCachedZapsByPubkey(
  pubkey: string,
  limit: number,
  until?: number
): CachedEvent[] {
  const db = safeGetDb()
  if (!db) {
    return []
  }
  try {
    const pk = pubkey.toLowerCase()
    const sql = until
      ? `SELECT * FROM nostr_event_cache
         WHERE kind = ? AND target_pubkey = ? AND created_at < ?
         ORDER BY created_at DESC LIMIT ?`
      : `SELECT * FROM nostr_event_cache
         WHERE kind = ? AND target_pubkey = ?
         ORDER BY created_at DESC LIMIT ?`
    const params = until
      ? [nostrKinds.Zap, pk, until, limit]
      : [nostrKinds.Zap, pk, limit]
    const { rows } = db.execute<CachedEventRow>(sql, params)
    return rows._array.map(rowToCachedEvent)
  } catch {
    return []
  }
}

export function getNewestCachedZapTimestamp(
  targetPubkey: string
): number | null {
  const db = safeGetDb()
  if (!db) {
    return null
  }
  try {
    const val = db
      .execute<NewestTimestampRow>(
        `SELECT MAX(created_at) as max_ts FROM nostr_event_cache
         WHERE kind = ? AND target_pubkey = ?`,
        [nostrKinds.Zap, targetPubkey.toLowerCase()]
      )
      .rows.item(0)?.max_ts
    return typeof val === 'number' ? val : null
  } catch {
    return null
  }
}

export function getNewestCachedTimestamp(
  kind: number,
  pubkey?: string
): number | null {
  const db = safeGetDb()
  if (!db) {
    return null
  }
  try {
    const sql = pubkey
      ? `SELECT MAX(created_at) as max_ts FROM nostr_event_cache
         WHERE kind = ? AND pubkey = ?`
      : `SELECT MAX(created_at) as max_ts FROM nostr_event_cache
         WHERE kind = ?`
    const params = pubkey ? [kind, pubkey.toLowerCase()] : [kind]
    const val = db.execute<NewestTimestampRow>(sql, params).rows.item(0)?.max_ts
    return typeof val === 'number' ? val : null
  } catch {
    return null
  }
}

/** Replaceable event (kind 0): an older version never overwrites a newer one. */
export function cacheProfile(
  pubkey: string,
  profile: NostrKind0Profile,
  eventId?: string,
  createdAt?: number
): void {
  const db = safeGetDb()
  if (!db) {
    return
  }
  try {
    const now = nowInSeconds()
    db.execute(
      `INSERT INTO nostr_profile_cache
       (pubkey, display_name, about, picture, banner, nip05, lud16, event_id, created_at, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pubkey) DO UPDATE SET
         display_name = excluded.display_name,
         about = excluded.about,
         picture = excluded.picture,
         banner = excluded.banner,
         nip05 = excluded.nip05,
         lud16 = excluded.lud16,
         event_id = excluded.event_id,
         created_at = excluded.created_at,
         cached_at = excluded.cached_at
       WHERE excluded.created_at >= nostr_profile_cache.created_at`,
      [
        pubkey.toLowerCase(),
        profile.displayName ?? null,
        profile.about ?? null,
        profile.picture ?? null,
        profile.banner ?? null,
        profile.nip05 ?? null,
        profile.lud16 ?? null,
        eventId ?? null,
        createdAt ?? now,
        now
      ]
    )
  } catch {
    // DB not ready — writes are best-effort
  }
}

export function getCachedProfile(pubkey: string): CachedProfile | null {
  const db = safeGetDb()
  if (!db) {
    return null
  }
  try {
    const r = db
      .execute<CachedProfileRow>(
        'SELECT * FROM nostr_profile_cache WHERE pubkey = ? LIMIT 1',
        [pubkey.toLowerCase()]
      )
      .rows.item(0)
    if (!r) {
      return null
    }
    return rowToCachedProfile(r)
  } catch {
    return null
  }
}

function rowToCachedProfile(r: CachedProfileRow): CachedProfile {
  return {
    about: r.about ?? undefined,
    banner: r.banner ?? undefined,
    cached_at: r.cached_at,
    created_at: r.created_at,
    displayName: r.display_name ?? undefined,
    event_id: r.event_id ?? undefined,
    lud16: r.lud16 ?? undefined,
    nip05: r.nip05 ?? undefined,
    picture: r.picture ?? undefined,
    pubkey: r.pubkey
  }
}

function escapeSqlLike(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_')
}

export function searchCachedProfiles(
  query: string,
  limit: number
): CachedProfile[] {
  const db = safeGetDb()
  const trimmed = query.trim().toLowerCase()
  if (!db || !trimmed || limit <= 0) {
    return []
  }
  try {
    const pattern = `%${escapeSqlLike(trimmed)}%`
    const { rows } = db.execute<CachedProfileRow>(
      `SELECT * FROM nostr_profile_cache
       WHERE LOWER(COALESCE(display_name, '')) LIKE ? ESCAPE '\\'
          OR LOWER(COALESCE(nip05, '')) LIKE ? ESCAPE '\\'
       ORDER BY cached_at DESC
       LIMIT ?`,
      [pattern, pattern, limit]
    )
    return rows._array.map(rowToCachedProfile)
  } catch {
    return []
  }
}

export function pruneCache(): void {
  const db = safeGetDb()
  if (!db) {
    return
  }
  try {
    const now = nowInSeconds()

    db.execute(
      'DELETE FROM nostr_event_cache WHERE is_own = 0 AND cached_at < ?',
      [now - NOSTR_EVENT_CACHE_MAX_AGE]
    )

    db.execute('DELETE FROM nostr_profile_cache WHERE cached_at < ?', [
      now - NOSTR_PROFILE_CACHE_MAX_AGE_SECS
    ])

    const count = countRows(
      db,
      'SELECT COUNT(*) as cnt FROM nostr_event_cache WHERE is_own = 0'
    )
    if (count > NOSTR_EVENT_CACHE_MAX_ROWS) {
      const excess = count - NOSTR_EVENT_CACHE_MAX_ROWS
      db.execute(
        `DELETE FROM nostr_event_cache WHERE event_id IN (
          SELECT event_id FROM nostr_event_cache
          WHERE is_own = 0
          ORDER BY cached_at ASC
          LIMIT ?
        )`,
        [excess]
      )
    }
  } catch {
    // prune is best-effort
  }
}

export function getCacheCounts(ownPubkeyHex: string): CacheCounts {
  const empty = {
    feedNotes: 0,
    ownNotes: 0,
    ownZaps: 0,
    profiles: 0,
    zapReceipts: 0
  }
  const db = safeGetDb()
  if (!db) {
    return empty
  }
  try {
    const pk = ownPubkeyHex.toLowerCase()

    const ownNotes = countRows(
      db,
      'SELECT COUNT(*) as cnt FROM nostr_event_cache WHERE is_own = 1 AND kind = 1 AND pubkey = ?',
      [pk]
    )
    const ownZaps = countRows(
      db,
      'SELECT COUNT(*) as cnt FROM nostr_event_cache WHERE kind = ? AND target_pubkey = ?',
      [nostrKinds.Zap, pk]
    )
    const feedNotes = countRows(
      db,
      'SELECT COUNT(*) as cnt FROM nostr_event_cache WHERE is_own = 0 AND kind = 1'
    )
    const zapReceipts = countRows(
      db,
      `SELECT COUNT(*) as cnt FROM nostr_event_cache WHERE is_own = 0 AND kind = ${nostrKinds.Zap}`
    )
    const profiles = countRows(
      db,
      'SELECT COUNT(*) as cnt FROM nostr_profile_cache'
    )

    return { feedNotes, ownNotes, ownZaps, profiles, zapReceipts }
  } catch {
    return empty
  }
}

export function clearCacheCategory(
  category: CacheCategory,
  ownPubkeyHex?: string
): void {
  const db = safeGetDb()
  if (!db) {
    return
  }
  const pk = ownPubkeyHex?.toLowerCase()

  switch (category) {
    case 'ownNotes': {
      if (pk) {
        db.execute(
          'DELETE FROM nostr_event_cache WHERE is_own = 1 AND kind = 1 AND pubkey = ?',
          [pk]
        )
      }
      break
    }
    case 'ownZaps': {
      if (pk) {
        db.execute(
          'DELETE FROM nostr_event_cache WHERE kind = ? AND target_pubkey = ?',
          [nostrKinds.Zap, pk]
        )
      }
      break
    }
    case 'feedNotes': {
      db.execute(
        'DELETE FROM nostr_event_cache WHERE is_own = 0 AND kind = 1',
        []
      )
      break
    }
    case 'zapReceipts': {
      db.execute(
        `DELETE FROM nostr_event_cache WHERE is_own = 0 AND kind = ${nostrKinds.Zap}`,
        []
      )
      break
    }
    case 'profiles': {
      db.execute('DELETE FROM nostr_profile_cache', [])
      break
    }
    default: {
      break
    }
  }
}

export function clearAllCache(): void {
  const db = safeGetDb()
  if (!db) {
    return
  }
  db.execute('DELETE FROM nostr_event_cache', [])
  db.execute('DELETE FROM nostr_profile_cache', [])
}

/** Drops everything cached for one identity: its notes, zaps it received and its profile. */
export function clearIdentityCache(hexPubkey: string): void {
  const db = safeGetDb()
  if (!db) {
    return
  }
  const pk = hexPubkey.toLowerCase()
  try {
    db.execute(
      'DELETE FROM nostr_event_cache WHERE pubkey = ? OR target_pubkey = ?',
      [pk, pk]
    )
    db.execute('DELETE FROM nostr_profile_cache WHERE pubkey = ?', [pk])
  } catch {
    // DB not ready — nothing cached to clear
  }
}
