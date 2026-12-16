import type { NfcTestPreset, NfcTestPresetId } from '@/types/models/Nfc'
import {
  buildSyntheticBip329Labels,
  buildSyntheticCashuToken,
  buildSyntheticEncryptedBackup,
  buildSyntheticPsbt,
  createTestPayloadPresetCatalog,
  makeTestPayloadPreset,
  SAMPLE_BECH32_ADDRESS,
  SAMPLE_BOLT11_INVOICE
} from '@/utils/testPayloads'

const SAMPLE_BIP21_URI =
  'bitcoin:bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh?amount=0.00210000&label=Satsigner%20NFC%20Test'
const LABELS_FIRST_SEED = 1000

export const NFC_TEST_PRESET_IDS: NfcTestPresetId[] = [
  'address',
  'bip21',
  'bolt11',
  'cashuSmall',
  'cashuLarge',
  'psbtSmall',
  'psbtLarge',
  'labels500',
  'backupMedium',
  'backupLarge',
  'stress1mb'
]

function createNfcTestPreset(id: NfcTestPresetId): NfcTestPreset {
  switch (id) {
    case 'address': {
      return makeTestPayloadPreset(
        'address',
        'Bitcoin Address (~42 B)',
        'Single Bech32 mainnet address',
        'address',
        SAMPLE_BECH32_ADDRESS
      )
    }
    case 'bip21': {
      return makeTestPayloadPreset(
        'bip21',
        'BIP-21 Payment URI (~100 B)',
        'Address with amount and label',
        'address',
        SAMPLE_BIP21_URI
      )
    }
    case 'bolt11': {
      return makeTestPayloadPreset(
        'bolt11',
        'Lightning Invoice (~260 B)',
        'BOLT11 payment request',
        'invoice',
        SAMPLE_BOLT11_INVOICE
      )
    }
    case 'cashuSmall': {
      return makeTestPayloadPreset(
        'cashuSmall',
        'Cashu Token — Single Proof (~320 B)',
        'Typical Cashu V4 ecash token (cashuB...)',
        'cashu',
        buildSyntheticCashuToken(320, 0x0a_1b_2c_3d)
      )
    }
    case 'cashuLarge': {
      return makeTestPayloadPreset(
        'cashuLarge',
        'Cashu Token — 64 Proofs (~12 KB)',
        'Large multi-proof Cashu V4 ecash bundle',
        'cashu',
        buildSyntheticCashuToken(12_288, 0x0b_2c_3d_4e)
      )
    }
    case 'psbtSmall': {
      return makeTestPayloadPreset(
        'psbtSmall',
        'Small PSBT (~1.5 KB)',
        'Typical 1-input 2-output single-sig PSBT hex',
        'psbt',
        buildSyntheticPsbt(1536, 0x11_a2_b3_c4)
      )
    }
    case 'psbtLarge': {
      return makeTestPayloadPreset(
        'psbtLarge',
        'Large Multisig PSBT (~16 KB)',
        'Multi-input 2-of-3 multisig PSBT hex',
        'psbt',
        buildSyntheticPsbt(16_384, 0x22_b3_c4_d5)
      )
    }
    case 'labels500': {
      return makeTestPayloadPreset(
        'labels500',
        'BIP-329 Labels (500 rows, ~75 KB)',
        'Highly compressible JSONL wallet labels',
        'labels',
        buildSyntheticBip329Labels(
          500,
          LABELS_FIRST_SEED,
          (row) => `NFC test payment #${row} — coffee & channel rebalance`
        )
      )
    }
    case 'backupMedium': {
      return makeTestPayloadPreset(
        'backupMedium',
        'Encrypted Backup — Medium (~128 KB)',
        'Incompressible AES-GCM encrypted wallet backup',
        'backup',
        buildSyntheticEncryptedBackup(131_000, 0x33_c4_d5_e6)
      )
    }
    case 'backupLarge': {
      return makeTestPayloadPreset(
        'backupLarge',
        'Encrypted Backup — Large (~512 KB)',
        'Large multi-account encrypted backup',
        'backup',
        buildSyntheticEncryptedBackup(524_200, 0x44_d5_e6_f7)
      )
    }
    case 'stress1mb': {
      return makeTestPayloadPreset(
        'stress1mb',
        'Stress Test — 1 MB (~1.0 MB)',
        'Maximum practical sustained NFC transfer test',
        'backup',
        buildSyntheticEncryptedBackup(1_048_450, 0x55_e6_f7_08)
      )
    }
    default: {
      return makeTestPayloadPreset(
        'address',
        'Bitcoin Address (~42 B)',
        'Single Bech32 mainnet address',
        'address',
        SAMPLE_BECH32_ADDRESS
      )
    }
  }
}

const nfcTestPresets = createTestPayloadPresetCatalog(
  NFC_TEST_PRESET_IDS,
  createNfcTestPreset
)

export const buildNfcTestPreset = nfcTestPresets.build
export const matchPresetBySha256 = nfcTestPresets.matchBySha256
