import { z } from 'zod'

export const BrantaLookupModeSchema = z.enum(['always', 'manual', 'off'])

export type BrantaLookupMode = z.infer<typeof BrantaLookupModeSchema>

type BrantaServiceNotice = 'incomplete' | 'tampered' | 'unavailable'

/** `mismatch` is ours: Branta matched another destination than the one paid. */
export type BrantaLookupNotice = BrantaServiceNotice | 'mismatch'

/** Named as in the SDK. Other Branta types are not payable here. */
export const BrantaDestinationSchema = z.object({
  type: z.enum(['ark_address', 'bitcoin_address', 'bolt11']),
  value: z.string().min(1)
})

export type BrantaDestination = z.infer<typeof BrantaDestinationSchema>

export const BrantaPayeeSchema = z.object({
  description: z.string(),
  logoUrl: z.string(),
  name: z.string(),
  parentLogoUrl: z.string().optional(),
  verifyUrl: z.string()
})

export type BrantaPayee = z.infer<typeof BrantaPayeeSchema>

export type BrantaMatch = {
  destinations: BrantaDestination[]
  payee: BrantaPayee
}

export type BrantaLookupResult = {
  match: BrantaMatch | null
  notice: BrantaServiceNotice | null
}
