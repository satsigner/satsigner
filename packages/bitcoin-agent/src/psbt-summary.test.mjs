import assert from 'node:assert/strict'
import test from 'node:test'

import { explainDescriptor, summarizePsbt } from './psbt-summary.mjs'

function encodeVarInt(n) {
  if (n < 0xfd) {
    return Buffer.from([n])
  }
  const buf = Buffer.alloc(3)
  buf[0] = 0xfd
  buf.writeUInt16LE(n, 1)
  return buf
}

function encodeKv(keyType, keyData, value) {
  const key = Buffer.concat([Buffer.from([keyType]), keyData])
  return Buffer.concat([
    encodeVarInt(key.length),
    key,
    encodeVarInt(value.length),
    value
  ])
}

function buildSamplePsbtBase64({
  inputValueSats = 100_000,
  outputValues = [60_000, 39_500],
  sequence = 0xff_ff_ff_fd,
  locktime = 850_000,
  includeWitnessUtxo = true,
  markSecondOutputChange = true
} = {}) {
  const p2wpkhScript = Buffer.concat([
    Buffer.from([0x00, 0x14]),
    Buffer.alloc(20, 0x11)
  ])
  const p2trScript = Buffer.concat([
    Buffer.from([0x51, 0x20]),
    Buffer.alloc(32, 0x22)
  ])

  const version = Buffer.alloc(4)
  version.writeInt32LE(2, 0)
  const prevHash = Buffer.alloc(32, 0xab)
  const vout = Buffer.alloc(4)
  vout.writeUInt32LE(1, 0)
  const seqBuf = Buffer.alloc(4)
  seqBuf.writeUInt32LE(sequence, 0)

  const outputBuffers = outputValues.map((val, idx) => {
    const valBuf = Buffer.alloc(8)
    valBuf.writeBigUInt64LE(BigInt(val), 0)
    const script = idx === 0 ? p2trScript : p2wpkhScript
    return Buffer.concat([valBuf, encodeVarInt(script.length), script])
  })

  const lockBuf = Buffer.alloc(4)
  lockBuf.writeUInt32LE(locktime, 0)

  const unsignedTx = Buffer.concat([
    version,
    encodeVarInt(1),
    prevHash,
    vout,
    encodeVarInt(0),
    seqBuf,
    encodeVarInt(outputValues.length),
    ...outputBuffers,
    lockBuf
  ])

  const globalMap = Buffer.concat([
    encodeKv(0x00, Buffer.alloc(0), unsignedTx),
    Buffer.from([0x00])
  ])

  const witnessVal = Buffer.alloc(8)
  witnessVal.writeBigUInt64LE(BigInt(inputValueSats), 0)
  const witnessUtxo = Buffer.concat([
    witnessVal,
    encodeVarInt(p2wpkhScript.length),
    p2wpkhScript
  ])

  const inputMap = Buffer.concat([
    includeWitnessUtxo
      ? encodeKv(0x01, Buffer.alloc(0), witnessUtxo)
      : Buffer.alloc(0),
    Buffer.from([0x00])
  ])

  const outMaps = outputValues.map((_, idx) => {
    if (markSecondOutputChange && idx === 1) {
      return Buffer.concat([
        encodeKv(0x02, Buffer.alloc(33, 0x02), Buffer.alloc(16, 0x00)),
        Buffer.from([0x00])
      ])
    }
    return Buffer.from([0x00])
  })

  const psbt = Buffer.concat([
    Buffer.from([0x70, 0x73, 0x62, 0x74, 0xff]),
    globalMap,
    inputMap,
    ...outMaps
  ])
  return psbt.toString('base64')
}

test('summarizePsbt parses inputs, outputs, change, fee, RBF, and locktime', () => {
  const psbt = buildSamplePsbtBase64()
  const summary = summarizePsbt(psbt)

  assert.equal(summary.version, 2)
  assert.equal(summary.totalInputSats, 100_000)
  assert.equal(summary.totalOutputSats, 99_500)
  assert.equal(summary.feeSats, 500)
  assert.equal(summary.rbfEnabled, true)
  assert.equal(summary.locktime, 850_000)
  assert.equal(summary.locktimeType, 'block_height')
  assert.equal(summary.outputs[0].scriptType, 'P2TR')
  assert.equal(summary.outputs[0].likelyChange, false)
  assert.equal(summary.outputs[1].scriptType, 'P2WPKH')
  assert.equal(summary.outputs[1].likelyChange, true)
  assert.deepEqual(summary.warnings, [])
})

test('summarizePsbt flags excessive fee ratio and missing witness UTXO', () => {
  const highFee = summarizePsbt(
    buildSamplePsbtBase64({
      inputValueSats: 100_000,
      outputValues: [50_000]
    })
  )
  assert.ok(
    highFee.warnings.some((item) => item.code === 'excessive_fee_ratio')
  )

  const missingUtxo = summarizePsbt(
    buildSamplePsbtBase64({ includeWitnessUtxo: false })
  )
  assert.equal(missingUtxo.feeSats, null)
  assert.ok(
    missingUtxo.warnings.some((item) => item.code === 'missing_input_utxo')
  )
})

test('explainDescriptor parses singlesig P2WPKH, multisig P2WSH, and flags xprv leaks', () => {
  const single = explainDescriptor(
    'wpkh([60c6c741/84h/1h/0h]tpubDCS6ckLeAhEMQnto4srse1X3xjcGW55345W6e7U8ck5QqZeUpBb5pyQP1kzvPogzX2dUJsPCCV27QschnSQNGBAyDb9vXiBxpdmhcjfU4N3/0/*)'
  )
  assert.equal(single.scriptType, 'P2WPKH')
  assert.equal(single.policyType, 'singlesig')
  assert.equal(single.fingerprint, '60c6c741')
  assert.equal(single.derivationPath, 'm/84h/1h/0h')
  assert.equal(single.network, 'testnet/signet')
  assert.equal(single.containsPrivateKey, false)

  const multi = explainDescriptor(
    'wsh(sortedmulti(2,[11111111/48h/0h/0h/2h]xpub6AAA/0/*,[22222222/48h/0h/0h/2h]xpub6BBB/0/*,[33333333/48h/0h/0h/2h]xpub6CCC/0/*))'
  )
  assert.equal(multi.scriptType, 'P2WSH')
  assert.equal(multi.policyType, 'multisig')
  assert.deepEqual(multi.quorum, { m: 2, n: 3 })
  assert.equal(multi.network, 'bitcoin')

  const leaked = explainDescriptor(
    'wpkh([60c6c741/84h/0h/0h]xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi/0/*)'
  )
  assert.equal(leaked.containsPrivateKey, true)
  assert.ok(
    leaked.warnings.some((item) => item.code === 'private_key_in_descriptor')
  )
})
