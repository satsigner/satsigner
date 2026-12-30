import { NETWORK_LOG_FILTER_KEYS } from '@/constants/networkLog'
import { t } from '@/locales'
import type {
  NetworkLogEntry,
  NetworkLogField,
  NetworkLogFilterKey,
  NetworkLogFilters
} from '@/types/models/NetworkLog'
import { toSafeCsvCell } from '@/utils/csv'

const CSV_COLUMNS: [string, (entry: NetworkLogEntry) => string | undefined][] =
  [
    ['timestamp', (entry) => new Date(entry.time).toISOString()],
    ['url', (entry) => entry.url],
    ['protocol', (entry) => entry.protocol],
    ['method', (entry) => entry.method],
    ['operation', (entry) => entry.operation],
    ['status', (entry) => entry.status],
    ['status_code', (entry) => entry.statusCode?.toString()],
    ['event', (entry) => entry.event],
    ['context', (entry) => entry.context],
    ['duration_ms', (entry) => entry.durationMs?.toString()],
    ['source', (entry) => entry.source],
    ['error', (entry) => entry.error]
  ]

function matchesQuery(entry: NetworkLogEntry, query: string): boolean {
  return [
    entry.url,
    entry.event,
    entry.operation,
    entry.method,
    entry.statusCode?.toString(),
    entry.error
  ].some((text) => text?.toLowerCase().includes(query))
}

function matchesSelection(
  selected: readonly string[],
  value: string | undefined
): boolean {
  return (
    selected.length === 0 || (value !== undefined && selected.includes(value))
  )
}

/** Matching entries, newest first. Options of one filter widen it. */
export function filterNetworkLog(
  entries: NetworkLogEntry[],
  query: string,
  filters: NetworkLogFilters
): NetworkLogEntry[] {
  const normalizedQuery = query.trim().toLowerCase()
  return entries
    .filter(
      (entry) =>
        NETWORK_LOG_FILTER_KEYS.every((key) =>
          matchesSelection(filters[key], entry[key])
        ) && matchesQuery(entry, normalizedQuery)
    )
    .toReversed()
}

/**
 * The logged version of an entry shown earlier, which has the result of a
 * request that was pending. Ids are reused, so the time has to match too.
 */
export function findLatestEntry(
  entries: NetworkLogEntry[],
  shown: NetworkLogEntry | null
): NetworkLogEntry | null {
  const latest = entries.find(
    ({ id, time }) => id === shown?.id && time === shown.time
  )
  return latest ?? shown
}

/** Status is translated; the other filters hold protocol names and slugs. */
export function getNetworkLogFilterLabel(
  key: NetworkLogFilterKey,
  value: string
): string {
  return key === 'status'
    ? t(`settings.developer.network.status.${value}`)
    : value
}

/** Active search and filter values, as shown above the results. */
export function describeNetworkLogFilters(
  query: string,
  filters: NetworkLogFilters
): string[] {
  const trimmedQuery = query.trim()
  return [
    ...(trimmedQuery ? [`"${trimmedQuery}"`] : []),
    ...NETWORK_LOG_FILTER_KEYS.flatMap((key) =>
      filters[key].map((value) => getNetworkLogFilterLabel(key, value))
    )
  ]
}

function uniqueSorted<T extends string>(values: (T | undefined)[]): T[] {
  return [...new Set(values)]
    .filter((value) => value !== undefined)
    .toSorted((left, right) => left.localeCompare(right))
}

/** Values worth offering as filters: the ones the log contains. */
export function getNetworkLogFilterOptions(
  entries: NetworkLogEntry[]
): NetworkLogFilters {
  return {
    context: uniqueSorted(entries.map((entry) => entry.context)),
    method: uniqueSorted(entries.map((entry) => entry.method)),
    protocol: uniqueSorted(entries.map((entry) => entry.protocol)),
    status: uniqueSorted(entries.map((entry) => entry.status))
  }
}

function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value)
    ? values.filter((current) => current !== value)
    : [...values, value]
}

export function toggleNetworkLogFilter<Key extends NetworkLogFilterKey>(
  filters: NetworkLogFilters,
  key: Key,
  value: NetworkLogFilters[Key][number]
): NetworkLogFilters {
  return { ...filters, [key]: toggle<string>(filters[key], value) }
}

/** The last visible field stays, or rows would be empty. */
export function toggleNetworkLogField(
  fields: NetworkLogField[],
  field: NetworkLogField
): NetworkLogField[] {
  const next = toggle(fields, field)
  return next.length > 0 ? next : fields
}

export function networkLogToCsv(entries: NetworkLogEntry[]): string {
  const header = CSV_COLUMNS.map(([name]) => name).join(',')
  const rows = entries.map((entry) =>
    CSV_COLUMNS.map(([, read]) => toSafeCsvCell(read(entry))).join(',')
  )
  return [header, ...rows].join('\n')
}

export function getNetworkLogFilename(now: Date): string {
  return `satsigner-network-log-${now.toISOString().replaceAll(/[:.]/g, '-')}.csv`
}
