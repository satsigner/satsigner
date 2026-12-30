import { tn as _tn } from '@/locales'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'
import { formatMilliseconds } from '@/utils/format'

const tn = _tn('settings.developer.network')

type NetworkLogDetailKey =
  | 'context'
  | 'duration'
  | 'endpoint'
  | 'error'
  | 'method'
  | 'operation'
  | 'protocol'
  | 'source'
  | 'status'
  | 'statusCode'
  | 'time'
  | 'timeout'
  | 'trigger'

export type NetworkLogDetail = {
  explanation?: string
  isCopyable?: boolean
  key: NetworkLogDetailKey
  label: string
  value: string
}

type DetailText = Pick<NetworkLogDetail, 'explanation' | 'isCopyable'> & {
  value: string | undefined
}

function explain(key: NetworkLogDetailKey): string {
  return tn(`detail.explanation.${key}`)
}

function describeDuration(durationMs: number | undefined): DetailText {
  return durationMs === undefined
    ? {
        explanation: tn('detail.explanation.durationPending'),
        value: tn('detail.noResult')
      }
    : {
        explanation: explain('duration'),
        value: formatMilliseconds(durationMs)
      }
}

function describeTimeout(timeoutMs: number | undefined): DetailText {
  return timeoutMs === undefined
    ? {
        explanation: tn('detail.explanation.timeoutUnknown'),
        value: tn('detail.notRecorded')
      }
    : { explanation: explain('timeout'), value: formatMilliseconds(timeoutMs) }
}

function describeEntry(
  entry: NetworkLogEntry
): [NetworkLogDetailKey, DetailText][] {
  const { context, event, protocol, source, status } = entry
  return [
    ['trigger', { explanation: tn(`eventDescription.${event}`), value: event }],
    [
      'context',
      { explanation: tn(`contextDescription.${context}`), value: context }
    ],
    [
      'endpoint',
      { explanation: explain('endpoint'), isCopyable: true, value: entry.url }
    ],
    [
      'status',
      {
        explanation: tn(`detail.statusDescription.${status}`),
        value: tn(`status.${status}`)
      }
    ],
    [
      'statusCode',
      {
        explanation: explain('statusCode'),
        value: entry.statusCode?.toString()
      }
    ],
    ['error', { explanation: explain('error'), value: entry.error }],
    ['time', { value: new Date(entry.time).toLocaleString() }],
    ['duration', describeDuration(entry.durationMs)],
    ['timeout', describeTimeout(entry.timeoutMs)],
    [
      'protocol',
      { explanation: tn(`protocolDescription.${protocol}`), value: protocol }
    ],
    ['method', { explanation: explain('method'), value: entry.method }],
    [
      'operation',
      { explanation: explain('operation'), value: entry.operation }
    ],
    [
      'source',
      {
        explanation: tn(`detail.sourceDescription.${source}`),
        value: tn(`source.${source}`)
      }
    ]
  ]
}

/** Values the entry has, each explained in plain words. */
export function getNetworkLogDetails(
  entry: NetworkLogEntry
): NetworkLogDetail[] {
  return describeEntry(entry).flatMap(([key, { value, ...text }]) =>
    value ? [{ ...text, key, label: tn(`detail.label.${key}`), value }] : []
  )
}
