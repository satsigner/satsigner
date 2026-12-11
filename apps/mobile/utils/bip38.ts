import ecc from '@bitcoinerlab/secp256k1'
import { ecb } from '@noble/ciphers/aes.js'
import { scryptAsync } from '@noble/hashes/scrypt'
import { sha256 } from '@noble/hashes/sha256'
import * as bitcoinjs from 'bitcoinjs-lib'
import bs58check from 'bs58check'

import {
  BIP38_ADDRESS_HASH_LENGTH,
  BIP38_ADDRESS_HASH_OFFSET,
  BIP38_DERIVED_HALF2_OFFSET,
  BIP38_EC_COMPRESSED_MASK,
  BIP38_EC_ENCRYPTED_PART1_OFFSET,
  BIP38_EC_ENCRYPTED_PART2_OFFSET,
  BIP38_EC_LOT_SEQUENCE_MASK,
  BIP38_EC_PREFACTOR_SCRYPT_PARAMS,
  BIP38_EC_QUARTER_LENGTH,
  BIP38_EC_SEEDB_SCRYPT_PARAMS,
  BIP38_ENCRYPTED_HALF2_OFFSET,
  BIP38_FLAG_INDEX,
  BIP38_HALF_KEY_LENGTH,
  BIP38_KEY_DATA_OFFSET,
  BIP38_NO_EC_COMPRESSED_FLAG,
  BIP38_NO_EC_SCRYPT_PARAMS,
  BIP38_NO_EC_UNCOMPRESSED_FLAG,
  BIP38_OWNER_SALT_WITH_LOT_LENGTH,
  BIP38_PAYLOAD_LENGTH,
  BIP38_PREFIX,
  BIP38_PREFIX_BYTE,
  BIP38_TYPE_EC_MULTIPLY,
  BIP38_TYPE_INDEX,
  BIP38_TYPE_NO_EC_MULTIPLY
} from '@/constants/bip38'
import { PRIVATE_KEY_BYTE_LENGTH, SECP256K1_ORDER } from '@/constants/btc'
import type { Bip38DecryptResult } from '@/types/bips/38'

function bytesToBigInt(bytes: Uint8Array): bigint {
  return BigInt(`0x${Buffer.from(bytes).toString('hex')}`)
}

function bigIntToBytes32(value: bigint): Uint8Array {
  const hex = value.toString(16).padStart(PRIVATE_KEY_BYTE_LENGTH * 2, '0')
  return Uint8Array.from(Buffer.from(hex, 'hex'))
}

function multiplyScalarsModN(a: Uint8Array, b: Uint8Array): Uint8Array | null {
  const product = (bytesToBigInt(a) * bytesToBigInt(b)) % SECP256K1_ORDER
  if (product === 0n) {
    return null
  }
  return bigIntToBytes32(product)
}

function decodeBip38Payload(value: string): Uint8Array | undefined {
  const trimmed = value.trim()
  if (!trimmed.startsWith(BIP38_PREFIX)) {
    return undefined
  }
  try {
    const decoded = bs58check.decode(trimmed)
    if (decoded.length !== BIP38_PAYLOAD_LENGTH) {
      return undefined
    }
    if (decoded[0] !== BIP38_PREFIX_BYTE) {
      return undefined
    }
    if (
      decoded[BIP38_TYPE_INDEX] !== BIP38_TYPE_NO_EC_MULTIPLY &&
      decoded[BIP38_TYPE_INDEX] !== BIP38_TYPE_EC_MULTIPLY
    ) {
      return undefined
    }
    return decoded
  } catch {
    return undefined
  }
}

export function isBip38(value: string): boolean {
  const payload = decodeBip38Payload(value)
  if (!payload) {
    return false
  }
  if (payload[BIP38_TYPE_INDEX] === BIP38_TYPE_NO_EC_MULTIPLY) {
    return (
      payload[BIP38_FLAG_INDEX] === BIP38_NO_EC_COMPRESSED_FLAG ||
      payload[BIP38_FLAG_INDEX] === BIP38_NO_EC_UNCOMPRESSED_FLAG
    )
  }
  return true
}

function doubleSha256(data: Uint8Array): Uint8Array {
  return sha256(sha256(data))
}

function xorBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length)
  for (let i = 0; i < a.length; i += 1) {
    out[i] = a[i] ^ b[i]
  }
  return out
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false
  }
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

function addressHashForPrivateKey(
  privateKey: Uint8Array,
  compressed: boolean
): Uint8Array | undefined {
  if (!ecc.isPrivate(privateKey)) {
    return undefined
  }
  const pubkey = ecc.pointFromScalar(privateKey, compressed)
  if (!pubkey) {
    return undefined
  }
  const { address } = bitcoinjs.payments.p2pkh({
    network: bitcoinjs.networks.bitcoin,
    pubkey: Buffer.from(pubkey)
  })
  if (!address) {
    return undefined
  }
  const addressBytes = new TextEncoder().encode(address)
  return doubleSha256(addressBytes).subarray(0, BIP38_ADDRESS_HASH_LENGTH)
}

function decryptAesEcbBlock(key: Uint8Array, block: Uint8Array): Uint8Array {
  const cipher = ecb(key, { disablePadding: true })
  return cipher.decrypt(block)
}

async function decryptNoEcMultiply(
  payload: Uint8Array,
  passphraseBytes: Uint8Array
): Promise<Bip38DecryptResult> {
  const flagByte = payload.at(BIP38_FLAG_INDEX)
  if (
    flagByte !== BIP38_NO_EC_COMPRESSED_FLAG &&
    flagByte !== BIP38_NO_EC_UNCOMPRESSED_FLAG
  ) {
    return { ok: false, reason: 'invalid' }
  }
  const compressed = flagByte === BIP38_NO_EC_COMPRESSED_FLAG
  const addressHash = payload.subarray(
    BIP38_ADDRESS_HASH_OFFSET,
    BIP38_KEY_DATA_OFFSET
  )
  const encryptedHalf1 = payload.subarray(
    BIP38_KEY_DATA_OFFSET,
    BIP38_ENCRYPTED_HALF2_OFFSET
  )
  const encryptedHalf2 = payload.subarray(BIP38_ENCRYPTED_HALF2_OFFSET)

  const derived = await scryptAsync(
    passphraseBytes,
    addressHash,
    BIP38_NO_EC_SCRYPT_PARAMS
  )
  const derivedHalf1 = derived.subarray(0, BIP38_DERIVED_HALF2_OFFSET)
  const derivedHalf2 = derived.subarray(BIP38_DERIVED_HALF2_OFFSET)

  const decryptedHalf1 = decryptAesEcbBlock(derivedHalf2, encryptedHalf1)
  const decryptedHalf2 = decryptAesEcbBlock(derivedHalf2, encryptedHalf2)

  const privateKey = concatBytes(
    xorBytes(decryptedHalf1, derivedHalf1.subarray(0, BIP38_HALF_KEY_LENGTH)),
    xorBytes(decryptedHalf2, derivedHalf1.subarray(BIP38_HALF_KEY_LENGTH))
  )

  const expectedHash = addressHashForPrivateKey(privateKey, compressed)
  if (!expectedHash || !bytesEqual(expectedHash, addressHash)) {
    return { ok: false, reason: 'wrongPassphrase' }
  }

  return {
    compressed,
    ok: true,
    privateKeyHex: Buffer.from(privateKey).toString('hex')
  }
}

async function decryptEcMultiply(
  payload: Uint8Array,
  passphraseBytes: Uint8Array
): Promise<Bip38DecryptResult> {
  const flagByte = payload.at(BIP38_FLAG_INDEX) ?? 0
  const compressed = (flagByte & BIP38_EC_COMPRESSED_MASK) !== 0
  const hasLotSequence = (flagByte & BIP38_EC_LOT_SEQUENCE_MASK) !== 0

  const addressHash = payload.subarray(
    BIP38_ADDRESS_HASH_OFFSET,
    BIP38_KEY_DATA_OFFSET
  )
  const ownerEntropy = payload.subarray(
    BIP38_KEY_DATA_OFFSET,
    BIP38_EC_ENCRYPTED_PART1_OFFSET
  )
  const ownerSalt = hasLotSequence
    ? ownerEntropy.subarray(0, BIP38_OWNER_SALT_WITH_LOT_LENGTH)
    : ownerEntropy
  const encryptedPart1 = payload.subarray(
    BIP38_EC_ENCRYPTED_PART1_OFFSET,
    BIP38_EC_ENCRYPTED_PART2_OFFSET
  )
  const encryptedPart2 = payload.subarray(BIP38_EC_ENCRYPTED_PART2_OFFSET)

  const preFactor = await scryptAsync(
    passphraseBytes,
    ownerSalt,
    BIP38_EC_PREFACTOR_SCRYPT_PARAMS
  )
  const passFactor = hasLotSequence
    ? doubleSha256(concatBytes(preFactor, ownerEntropy))
    : preFactor

  if (!ecc.isPrivate(passFactor)) {
    return { ok: false, reason: 'wrongPassphrase' }
  }
  const passPoint = ecc.pointFromScalar(passFactor, true)
  if (!passPoint) {
    return { ok: false, reason: 'wrongPassphrase' }
  }

  const derived = await scryptAsync(
    passPoint,
    concatBytes(addressHash, ownerEntropy),
    BIP38_EC_SEEDB_SCRYPT_PARAMS
  )
  const derivedHalf1 = derived.subarray(0, BIP38_DERIVED_HALF2_OFFSET)
  const derivedHalf2 = derived.subarray(BIP38_DERIVED_HALF2_OFFSET)

  const decryptedPart2 = xorBytes(
    decryptAesEcbBlock(derivedHalf2, encryptedPart2),
    derivedHalf1.subarray(BIP38_HALF_KEY_LENGTH)
  )
  const encryptedHalf1 = concatBytes(
    encryptedPart1,
    decryptedPart2.subarray(0, BIP38_EC_QUARTER_LENGTH)
  )
  const decryptedPart1 = xorBytes(
    decryptAesEcbBlock(derivedHalf2, encryptedHalf1),
    derivedHalf1.subarray(0, BIP38_HALF_KEY_LENGTH)
  )

  const seedB = concatBytes(
    decryptedPart1,
    decryptedPart2.subarray(BIP38_EC_QUARTER_LENGTH)
  )
  const factorB = doubleSha256(seedB)
  if (!ecc.isPrivate(factorB)) {
    return { ok: false, reason: 'wrongPassphrase' }
  }

  const privateKey = multiplyScalarsModN(passFactor, factorB)
  if (!privateKey || privateKey.length !== PRIVATE_KEY_BYTE_LENGTH) {
    return { ok: false, reason: 'wrongPassphrase' }
  }

  const expectedHash = addressHashForPrivateKey(privateKey, compressed)
  if (!expectedHash || !bytesEqual(expectedHash, addressHash)) {
    return { ok: false, reason: 'wrongPassphrase' }
  }

  return {
    compressed,
    ok: true,
    privateKeyHex: Buffer.from(privateKey).toString('hex')
  }
}

export function decryptBip38(
  encryptedKey: string,
  passphrase: string
): Promise<Bip38DecryptResult> {
  const payload = decodeBip38Payload(encryptedKey)
  if (!payload) {
    return Promise.resolve({ ok: false, reason: 'invalid' })
  }

  const passphraseBytes = new TextEncoder().encode(passphrase.normalize('NFC'))

  if (payload[BIP38_TYPE_INDEX] === BIP38_TYPE_NO_EC_MULTIPLY) {
    return decryptNoEcMultiply(payload, passphraseBytes)
  }
  return decryptEcMultiply(payload, passphraseBytes)
}
