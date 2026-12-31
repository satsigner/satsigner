import type { BrantaPayee } from '@/types/models/Branta'

type OutputKind = 'fakeMix' | 'change'

export type Output = {
  localId: string
  to: string
  amount: number
  label: string
  kind?: OutputKind
  branta?: BrantaPayee
  /** The address Branta matched for `branta`. Drafts of older versions lack it. */
  brantaAddress?: string
}
