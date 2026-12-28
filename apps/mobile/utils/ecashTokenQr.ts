import { STATIC_QR_DEFAULT_ECL } from '@/constants/qr'
import { QR_DATA_CAPACITY } from '@/utils/bbrq/consts'
import { getURBytesFragments } from '@/utils/ur'

const { 40: LARGEST_QR } = QR_DATA_CAPACITY
const BYTE_ENCODING = 4
const ECLS_BY_ROBUSTNESS = ['H', 'Q', 'M', 'L'] as const
const UR_FRAGMENT_SIZE = 200

/** Best error correction that still fits the token in one QR code, if any. */
export function getStaticTokenQrEcl(token: string) {
  return ECLS_BY_ROBUSTNESS.find(
    (ecl) => token.length <= LARGEST_QR[ecl][BYTE_ENCODING]
  )
}

export function isTokenLongForStaticQr(token: string): boolean {
  return getStaticTokenQrEcl(token) !== STATIC_QR_DEFAULT_ECL
}

export function getTokenQrFrames(token: string): string[] {
  try {
    return getURBytesFragments(token, UR_FRAGMENT_SIZE)
  } catch {
    // Without the animated frames the token can still be shown and copied.
    return [token]
  }
}
