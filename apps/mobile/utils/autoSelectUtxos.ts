import { AUTO_SELECT_FROM_URI_SEARCH_PARAM } from '@/constants/autoSelectUtxos'
import { DUST_LIMIT, SATS_PER_BITCOIN } from '@/constants/btc'
import type { AutoSelectUtxosAlgorithm } from '@/types/models/AutoSelectUtxos'
import { parseBitcoinUri } from '@/utils/bip321'
import { ensureBitcoinPrefix } from '@/utils/parse'

export function isUriPaymentAmount(amountSats: number): boolean {
  return amountSats >= DUST_LIMIT
}

export function isAutoSelectFromUriSearchParam(
  value: string | string[] | undefined
): boolean {
  if (Array.isArray(value)) {
    return value[0] === AUTO_SELECT_FROM_URI_SEARCH_PARAM
  }
  return value === AUTO_SELECT_FROM_URI_SEARCH_PARAM
}

export function bitcoinAmountBtcToSats(amountBtc: number): number {
  return Math.round(amountBtc * SATS_PER_BITCOIN)
}

export function shouldAutoSelectUtxosFromParsedAmount(
  amountBtc: number | undefined
): boolean {
  if (amountBtc === undefined || amountBtc <= 0) {
    return false
  }
  return isUriPaymentAmount(bitcoinAmountBtcToSats(amountBtc))
}

export function getBitcoinUriAmountSats(cleaned: string): number | null {
  const parsed = parseBitcoinUri(ensureBitcoinPrefix(cleaned))
  if (!parsed.isValid || !parsed.amount || parsed.amount <= 0) {
    return null
  }

  return bitcoinAmountBtcToSats(parsed.amount)
}

export function shouldAutoSelectUtxosFromBitcoinUri(cleaned: string): boolean {
  const amountSats = getBitcoinUriAmountSats(cleaned)
  return amountSats !== null && isUriPaymentAmount(amountSats)
}

export function shouldApplyDefaultAutoSelectFromUri({
  algorithm,
  decoyAddress,
  outputsLength
}: {
  algorithm: AutoSelectUtxosAlgorithm
  decoyAddress?: string
  outputsLength: number
}): boolean {
  if (outputsLength === 0) {
    return false
  }

  if (algorithm === 'user') {
    return false
  }

  if (algorithm === 'privacy' && !decoyAddress) {
    return false
  }

  return true
}

/**
 * Coin selection a URI send starts with. STONEWALL rewrites outputs, which
 * breaks a pj= mailbox payment, and a board deposits into the user's own Ark
 * wallet, where its decoy output only adds fees.
 */
export function resolveUriAutoSelectAlgorithm({
  defaultAlgorithm,
  isArkBoardFunding,
  isPayjoin
}: {
  defaultAlgorithm: AutoSelectUtxosAlgorithm
  isArkBoardFunding: boolean
  isPayjoin: boolean
}): AutoSelectUtxosAlgorithm {
  if (isPayjoin || isArkBoardFunding) {
    return 'efficiency'
  }
  return defaultAlgorithm
}

/**
 * Whether choosing a selection method has anything to do. An automatic
 * method runs again even when it is already active: the outputs or the fee
 * rate may have changed since it picked the inputs.
 */
export function shouldApplyUtxoSelection(
  requested: AutoSelectUtxosAlgorithm,
  active: AutoSelectUtxosAlgorithm
): boolean {
  return requested !== 'user' || active !== 'user'
}

/**
 * The inputs "User" restores. They are captured only while the user's own
 * selection is active, so moving between automatic methods keeps them. An
 * empty selection is not kept, so "User" goes back to pick inputs instead.
 */
export function rememberUserSelection<Input>(
  activeAlgorithm: AutoSelectUtxosAlgorithm,
  currentInputs: Input[],
  savedInputs: Input[] | undefined
): Input[] | undefined {
  if (activeAlgorithm !== 'user') {
    return savedInputs
  }
  if (currentInputs.length === 0) {
    return undefined
  }
  return currentInputs
}

const AUTO_SELECT_UTXO_TITLE_KEYS = {
  efficiency: 'transaction.build.options.autoSelect.utxos.efficiency.title',
  privacy: 'transaction.build.options.autoSelect.utxos.privacy.title',
  user: 'transaction.build.options.autoSelect.utxos.user.title'
} as const satisfies Record<AutoSelectUtxosAlgorithm, string>

const AUTO_SELECT_UTXO_DESCRIPTION_KEYS = {
  efficiency:
    'transaction.build.options.autoSelect.utxos.efficiency.description',
  privacy: 'transaction.build.options.autoSelect.utxos.privacy.description',
  user: 'transaction.build.options.autoSelect.utxos.user.description'
} as const satisfies Record<AutoSelectUtxosAlgorithm, string>

export function autoSelectUtxosTitleKey(
  algorithm: AutoSelectUtxosAlgorithm
): (typeof AUTO_SELECT_UTXO_TITLE_KEYS)[AutoSelectUtxosAlgorithm] {
  return AUTO_SELECT_UTXO_TITLE_KEYS[algorithm]
}

export function autoSelectUtxosDescriptionKey(
  algorithm: AutoSelectUtxosAlgorithm
): (typeof AUTO_SELECT_UTXO_DESCRIPTION_KEYS)[AutoSelectUtxosAlgorithm] {
  return AUTO_SELECT_UTXO_DESCRIPTION_KEYS[algorithm]
}
