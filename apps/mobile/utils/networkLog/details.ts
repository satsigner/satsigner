import { MS_PER_SECOND } from '@/constants/time'
import { tn as _tn } from '@/locales'
import type { NetworkLogEntry } from '@/types/models/NetworkLog'

const tn = _tn('settings.developer.network')

export type NetworkLogDetail = {
  explanation: string
  key: string
  label: string
  value: string
}

function formatMilliseconds(ms: number): string {
  return ms < MS_PER_SECOND
    ? `${ms} ms`
    : `${Number((ms / MS_PER_SECOND).toFixed(2))} s`
}

function detail(
  key: string,
  value: string | undefined,
  explanation = tn(`detail.explanation.${key}`)
): NetworkLogDetail[] {
  return value
    ? [{ explanation, key, label: tn(`detail.label.${key}`), value }]
    : []
}

/** Everything known about an entry, each value explained in plain words. */
export function getNetworkLogDetails(
  entry: NetworkLogEntry
): NetworkLogDetail[] {
  const { durationMs, timeoutMs } = entry
  return [
    ...detail('trigger', entry.event, tn(`eventDescription.${entry.event}`)),
    ...detail(
      'context',
      entry.context,
      tn(`contextDescription.${entry.context}`)
    ),
    ...detail('endpoint', entry.url),
    ...detail(
      'status',
      tn(`status.${entry.status}`),
      tn(`detail.statusDescription.${entry.status}`)
    ),
    ...detail('statusCode', entry.statusCode?.toString()),
    ...detail('error', entry.error),
    ...detail('time', new Date(entry.time).toLocaleString(), ''),
    ...(durationMs === undefined
      ? detail(
          'duration',
          tn('detail.noResult'),
          tn('detail.explanation.durationPending')
        )
      : detail('duration', formatMilliseconds(durationMs))),
    ...(timeoutMs === undefined
      ? detail(
          'timeout',
          tn('detail.notRecorded'),
          tn('detail.explanation.timeoutUnknown')
        )
      : detail('timeout', formatMilliseconds(timeoutMs))),
    ...detail(
      'protocol',
      entry.protocol,
      tn(`protocolDescription.${entry.protocol}`)
    ),
    ...detail('method', entry.method),
    ...detail('operation', entry.operation),
    ...detail(
      'source',
      tn(`source.${entry.source}`),
      tn(`detail.sourceDescription.${entry.source}`)
    )
  ]
}
