import type { TestPayloadPreset } from '@/types/models/TestPayload'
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

export type QrPayloadKind =
  | 'address'
  | 'invoice'
  | 'cashu'
  | 'psbt'
  | 'labels'
  | 'backup'
  | 'text'

export type QrTestPresetId =
  | 'address'
  | 'bip21'
  | 'bolt11'
  | 'cashuSmall'
  | 'cashuLarge'
  | 'psbtSmall'
  | 'psbtLarge'
  | 'labels250'
  | 'labels500'
  | 'backupMedium'
  | 'backupLarge'
  | 'stress256kb'

export type QrTestPreset = TestPayloadPreset<QrTestPresetId, QrPayloadKind>

const SAMPLE_BIP21_URI =
  'bitcoin:bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh?amount=0.00210000&label=Satsigner%20QR%20Test'
const LABELS_FIRST_SEED = 2000

function qrTestLabel(row: number) {
  return `QR test payment #${row} — hardware signing & utxo consolidation`
}

export const QR_TEST_PRESET_IDS: QrTestPresetId[] = [
  'address',
  'bip21',
  'bolt11',
  'cashuSmall',
  'cashuLarge',
  'psbtSmall',
  'psbtLarge',
  'labels250',
  'labels500',
  'backupMedium',
  'backupLarge',
  'stress256kb'
]

function createQrTestPreset(id: QrTestPresetId): QrTestPreset {
  switch (id) {
    case 'address': {
      return makeTestPayloadPreset(
        'address',
        'Bitcoin Address (~42 B)',
        'Single static Bech32 mainnet address',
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
    case 'labels250': {
      return makeTestPayloadPreset(
        'labels250',
        'BIP-329 Labels (250 rows, ~38 KB)',
        'Compressible JSONL wallet labels',
        'labels',
        buildSyntheticBip329Labels(250, LABELS_FIRST_SEED, qrTestLabel)
      )
    }
    case 'labels500': {
      return makeTestPayloadPreset(
        'labels500',
        'BIP-329 Labels (500 rows, ~76 KB)',
        'Large compressible JSONL wallet labels',
        'labels',
        buildSyntheticBip329Labels(500, LABELS_FIRST_SEED, qrTestLabel)
      )
    }
    case 'backupMedium': {
      return makeTestPayloadPreset(
        'backupMedium',
        'Encrypted Backup — Medium (~64 KB)',
        'Incompressible AES-GCM encrypted wallet backup',
        'backup',
        buildSyntheticEncryptedBackup(65_400, 0x33_c4_d5_e6)
      )
    }
    case 'backupLarge': {
      return makeTestPayloadPreset(
        'backupLarge',
        'Encrypted Backup — Large (~128 KB)',
        'Large multi-account encrypted backup',
        'backup',
        buildSyntheticEncryptedBackup(131_000, 0x44_d5_e6_f7)
      )
    }
    case 'stress256kb': {
      return makeTestPayloadPreset(
        'stress256kb',
        'Stress Test — 256 KB (~256 KB)',
        'Extreme incompressible animated QR stress test',
        'backup',
        buildSyntheticEncryptedBackup(262_000, 0x55_e6_f7_08)
      )
    }
    default: {
      return makeTestPayloadPreset(
        'address',
        'Bitcoin Address (~42 B)',
        'Single static Bech32 mainnet address',
        'address',
        SAMPLE_BECH32_ADDRESS
      )
    }
  }
}

const qrTestPresets = createTestPayloadPresetCatalog(
  QR_TEST_PRESET_IDS,
  createQrTestPreset
)

export const buildQrTestPreset = qrTestPresets.build
export const matchQrPresetBySha256 = qrTestPresets.matchBySha256
