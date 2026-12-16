// BIP38 encrypted private keys:
// https://github.com/bitcoin/bips/blob/master/bip-0038.mediawiki
export const BIP38_PREFIX = '6P'
export const BIP38_ENCODED_LENGTH = 58
export const BIP38_PAYLOAD_LENGTH = 39
export const BIP38_PREFIX_BYTE = 0x01
export const BIP38_TYPE_NO_EC_MULTIPLY = 0x42
export const BIP38_TYPE_EC_MULTIPLY = 0x43
export const BIP38_NO_EC_COMPRESSED_FLAG = 0xe0
export const BIP38_NO_EC_UNCOMPRESSED_FLAG = 0xc0
export const BIP38_EC_COMPRESSED_MASK = 0x20
export const BIP38_EC_LOT_SEQUENCE_MASK = 0x04

// Payload: prefix byte, type byte, flag byte, addresshash[4], key data[32].
export const BIP38_TYPE_INDEX = 1
export const BIP38_FLAG_INDEX = 2
export const BIP38_ADDRESS_HASH_OFFSET = 3
export const BIP38_ADDRESS_HASH_LENGTH = 4
export const BIP38_KEY_DATA_OFFSET =
  BIP38_ADDRESS_HASH_OFFSET + BIP38_ADDRESS_HASH_LENGTH
export const BIP38_HALF_KEY_LENGTH = 16

// Without EC multiply the key data is encryptedhalf1[16], encryptedhalf2[16].
export const BIP38_ENCRYPTED_HALF2_OFFSET =
  BIP38_KEY_DATA_OFFSET + BIP38_HALF_KEY_LENGTH

// With EC multiply it is ownerentropy[8], encryptedpart1[0...7] and
// encryptedpart2[16]. The rest of encryptedpart1 and of seedb come out of
// encryptedpart2, so both are split into 8-byte quarters.
export const BIP38_OWNER_ENTROPY_LENGTH = 8
export const BIP38_OWNER_SALT_WITH_LOT_LENGTH = 4
export const BIP38_EC_QUARTER_LENGTH = 8
export const BIP38_EC_ENCRYPTED_PART1_OFFSET =
  BIP38_KEY_DATA_OFFSET + BIP38_OWNER_ENTROPY_LENGTH
export const BIP38_EC_ENCRYPTED_PART2_OFFSET =
  BIP38_EC_ENCRYPTED_PART1_OFFSET + BIP38_EC_QUARTER_LENGTH

export const BIP38_DERIVED_HALF2_OFFSET = 32

export const BIP38_NO_EC_SCRYPT_PARAMS = {
  N: 16_384,
  dkLen: 64,
  p: 8,
  r: 8
} as const
export const BIP38_EC_PREFACTOR_SCRYPT_PARAMS = {
  N: 16_384,
  dkLen: 32,
  p: 8,
  r: 8
} as const
export const BIP38_EC_SEEDB_SCRYPT_PARAMS = {
  N: 1024,
  dkLen: 64,
  p: 1,
  r: 1
} as const
