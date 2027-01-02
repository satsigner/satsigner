/**
 * Maps Satsigner's mempool.space-shaped script type names onto the analysis
 * type vocabulary used by the ported heuristics.
 */

const SCRIPT_TYPE_BY_PREFIX: [RegExp, string][] = [
  [/^(bc1p|tb1p)/, 'v1_p2tr'],
  [/^(bc1q|tb1q)/, 'v0_p2wpkh'],
  [/^(3|2)/, 'p2sh'],
  [/^(1|m|n)/, 'p2pkh']
]

const P2WSH_MIN_LENGTH = 50

/**
 * Script type of an address, in the vocabulary the heuristics expect
 * (`v0_p2wpkh`, `v1_p2tr`, `p2sh`, ...). Returns undefined when the address is
 * missing or not recognized, so heuristics treat the field as unknown.
 */
export function scriptTypeOfAddress(address: string | undefined) {
  if (!address) {
    return undefined
  }

  for (const [pattern, scriptType] of SCRIPT_TYPE_BY_PREFIX) {
    if (!pattern.test(address)) {
      continue
    }
    if (scriptType !== 'v0_p2wpkh') {
      return scriptType
    }
    return address.length > P2WSH_MIN_LENGTH ? 'v0_p2wsh' : 'v0_p2wpkh'
  }
  return undefined
}

const OP_RETURN_PREFIX = '6a'

/** Script type of a raw output script (hex or byte array), when it is OP_RETURN. */
export function scriptTypeOfScript(script: string | number[] | undefined) {
  if (!script) {
    return undefined
  }
  const hex = Array.isArray(script)
    ? script.map((byte) => byte.toString(16).padStart(2, '0')).join('')
    : script
  return hex.startsWith(OP_RETURN_PREFIX) ? 'op_return' : undefined
}
