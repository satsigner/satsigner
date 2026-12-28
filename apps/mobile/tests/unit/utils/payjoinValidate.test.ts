/* eslint-disable jest/no-conditional-expect, jest/max-expects -- soft assertions when payjoin relay/fallback varies */
import * as bitcoinjs from 'bitcoinjs-lib'

import {
  isSelfTransfer,
  parseBip78ErrorBody,
  validatePayjoinProposal
} from '@/utils/payjoinValidate'

function buildPsbt(params: {
  inputs: { txid: string; vout: number }[]
  outputs: { script: Buffer; value: number }[]
}): bitcoinjs.Psbt {
  const psbt = new bitcoinjs.Psbt({ network: bitcoinjs.networks.testnet })
  for (const input of params.inputs) {
    psbt.addInput({
      hash: input.txid,
      index: input.vout,
      sequence: 0xff_ff_ff_fd,
      witnessUtxo: {
        script: Buffer.from(`0014${'11'.repeat(20)}`, 'hex'),
        value: 100_000n
      }
    })
  }
  for (const output of params.outputs) {
    psbt.addOutput({ script: output.script, value: BigInt(output.value) })
  }
  return psbt
}

const TXID_A = 'aa'.repeat(32)
const TXID_B = 'bb'.repeat(32)

const paymentScript = Buffer.from(`0014${'22'.repeat(20)}`, 'hex')
const changeScript = Buffer.from(`0014${'33'.repeat(20)}`, 'hex')
const receiverInputScript = Buffer.from(`0014${'44'.repeat(20)}`, 'hex')
const attackerScript = Buffer.from(`0014${'55'.repeat(20)}`, 'hex')
const paymentScriptHex = paymentScript.toString('hex')
const changeScriptHex = changeScript.toString('hex')

describe('payjoinValidate', () => {
  describe('parseBip78ErrorBody', () => {
    it('parses well-known error codes', () => {
      const err = parseBip78ErrorBody(
        JSON.stringify({
          errorCode: 'unavailable',
          message: 'Receiver offline'
        })
      )
      expect(err.errorCode).toBe('unavailable')
      expect(err.message).toBe('Receiver offline')
    })

    it('falls back to unknown for plain text', () => {
      expect(parseBip78ErrorBody('nope').errorCode).toBe('unknown')
    })

    it('maps unrecognized error codes to unknown', () => {
      const body = JSON.stringify({ errorCode: 'teapot', message: 'no' })
      expect(parseBip78ErrorBody(body)).toStrictEqual({
        errorCode: 'unknown',
        message: 'no'
      })
    })

    it('uses the raw body when the JSON is not an error object', () => {
      expect(parseBip78ErrorBody('null')).toStrictEqual({
        errorCode: 'unknown',
        message: 'null'
      })
      const noMessage = JSON.stringify({ errorCode: 'unavailable' })
      expect(parseBip78ErrorBody(noMessage)).toStrictEqual({
        errorCode: 'unavailable',
        message: noMessage
      })
    })
  })

  describe('isSelfTransfer', () => {
    it('returns true when all outputs are owned', () => {
      expect(
        isSelfTransfer({
          isScriptOwned: () => true,
          outputScriptsHex: ['aa', 'bb']
        })
      ).toBe(true)
    })

    it('returns false when any output is external', () => {
      expect(
        isSelfTransfer({
          isScriptOwned: (s) => s === 'aa',
          outputScriptsHex: ['aa', 'bb']
        })
      ).toBe(false)
    })
  })

  describe('validatePayjoinProposal', () => {
    const original = buildPsbt({
      inputs: [{ txid: TXID_A, vout: 0 }],
      outputs: [
        { script: paymentScript, value: 50_000 },
        { script: changeScript, value: 49_000 }
      ]
    })

    // Re-build proposal with same output count for pjos=0 happy path
    const proposalPjos0 = buildPsbt({
      inputs: [
        { txid: TXID_A, vout: 0 },
        { txid: TXID_B, vout: 1 }
      ],
      outputs: [
        { script: paymentScript, value: 50_000 },
        { script: changeScript, value: 148_500 }
      ]
    })

    it('accepts a valid pjos=0 proposal', () => {
      const result = validatePayjoinProposal({
        disableOutputSubstitution: true,
        isScriptOwned: (scriptHex) => scriptHex === changeScriptHex,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: proposalPjos0.toBase64()
      })
      expect(result.ok).toBe(true)
    })

    it('rejects when original input is missing', () => {
      const bad = buildPsbt({
        inputs: [{ txid: TXID_B, vout: 1 }],
        outputs: [{ script: paymentScript, value: 50_000 }]
      })
      const result = validatePayjoinProposal({
        disableOutputSubstitution: false,
        isScriptOwned: () => false,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: bad.toBase64()
      })
      expect(result.ok).toBe(false)
    })

    it('rejects proposal with no receiver input', () => {
      const result = validatePayjoinProposal({
        disableOutputSubstitution: true,
        isScriptOwned: () => false,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: original.toBase64()
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain('no receiver input')
      }
    })

    it('rejects output script substitution when pjos=0', () => {
      const substituted = buildPsbt({
        inputs: [
          { txid: TXID_A, vout: 0 },
          { txid: TXID_B, vout: 1 }
        ],
        outputs: [
          { script: attackerScript, value: 50_000 },
          { script: changeScript, value: 148_500 }
        ]
      })
      const result = validatePayjoinProposal({
        disableOutputSubstitution: true,
        isScriptOwned: () => false,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: substituted.toBase64()
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain('substituted')
      }
    })

    it('accepts an extra receiver output with a balanced fee contribution (pjos=1)', () => {
      // Receiver adds a 100_000 input and takes 99_500 back to itself; the
      // 500 sat difference plus the sender's 500 sat change drop cover the
      // higher fee, so the sender change decrease stays within the bound.
      const proposal = buildPsbt({
        inputs: [
          { txid: TXID_A, vout: 0 },
          { txid: TXID_B, vout: 1 }
        ],
        outputs: [
          { script: paymentScript, value: 50_000 },
          { script: changeScript, value: 48_500 },
          { script: receiverInputScript, value: 99_500 }
        ]
      })
      const result = validatePayjoinProposal({
        disableOutputSubstitution: false,
        isScriptOwned: (scriptHex) => scriptHex === changeScriptHex,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: proposal.toBase64()
      })
      expect(result.ok).toBe(true)
    })

    it('rejects a moved payment next to an added output when pjos=1', () => {
      const swapped = buildPsbt({
        inputs: [
          { txid: TXID_A, vout: 0 },
          { txid: TXID_B, vout: 1 }
        ],
        outputs: [
          { script: attackerScript, value: 50_000 },
          { script: changeScript, value: 48_500 },
          { script: receiverInputScript, value: 99_500 }
        ]
      })
      const result = validatePayjoinProposal({
        disableOutputSubstitution: false,
        isScriptOwned: (scriptHex) => scriptHex === changeScriptHex,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: swapped.toBase64()
      })
      expect(result.ok).toBe(false)
    })

    it('rejects draining sender change to fees when pjos=1', () => {
      const drained = buildPsbt({
        inputs: [
          { txid: TXID_A, vout: 0 },
          { txid: TXID_B, vout: 1 }
        ],
        outputs: [
          { script: paymentScript, value: 50_000 },
          { script: changeScript, value: 1 },
          { script: receiverInputScript, value: 100_000 }
        ]
      })
      const result = validatePayjoinProposal({
        disableOutputSubstitution: false,
        isScriptOwned: (scriptHex) => scriptHex === changeScriptHex,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: drained.toBase64()
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain('change')
      }
    })

    it('rejects a reduced payment amount when pjos=1', () => {
      const reduced = buildPsbt({
        inputs: [
          { txid: TXID_A, vout: 0 },
          { txid: TXID_B, vout: 1 }
        ],
        outputs: [
          { script: paymentScript, value: 10_000 },
          { script: changeScript, value: 148_500 }
        ]
      })
      const result = validatePayjoinProposal({
        disableOutputSubstitution: false,
        isScriptOwned: (scriptHex) => scriptHex === changeScriptHex,
        originalPsbtBase64: original.toBase64(),
        paymentAmountSats: 50_000,
        paymentScriptsHex: [paymentScriptHex],
        proposalPsbtBase64: reduced.toBase64()
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain('amount')
      }
    })

    describe('payment moved by the receiver', () => {
      const boardScript = Buffer.from(`5120${'66'.repeat(32)}`, 'hex')
      const otherPayeeScript = Buffer.from(`0014${'77'.repeat(20)}`, 'hex')

      function validateMove(params: {
        original?: bitcoinjs.Psbt
        outputs: { script: Buffer; value: number }[]
        inputs?: { txid: string; vout: number }[]
        disableOutputSubstitution?: boolean
        paymentScriptsHex?: string[]
      }) {
        return validatePayjoinProposal({
          disableOutputSubstitution: params.disableOutputSubstitution ?? false,
          isScriptOwned: (scriptHex) => scriptHex === changeScriptHex,
          originalPsbtBase64: (params.original ?? original).toBase64(),
          paymentAmountSats: 50_000,
          paymentScriptsHex: params.paymentScriptsHex ?? [
            paymentScriptHex,
            changeScriptHex
          ],
          proposalPsbtBase64: buildPsbt({
            inputs: params.inputs ?? [{ txid: TXID_A, vout: 0 }],
            outputs: params.outputs
          }).toBase64()
        })
      }

      it('is accepted without a receiver input', () => {
        expect(
          validateMove({
            outputs: [
              { script: boardScript, value: 50_000 },
              { script: changeScript, value: 49_000 }
            ]
          })
        ).toStrictEqual({ ok: true })
      })

      it('is accepted with a receiver input that shares the fee', () => {
        expect(
          validateMove({
            inputs: [
              { txid: TXID_A, vout: 0 },
              { txid: TXID_B, vout: 1 }
            ],
            outputs: [
              { script: boardScript, value: 149_900 },
              { script: changeScript, value: 48_900 }
            ],
            paymentScriptsHex: [paymentScriptHex]
          })
        ).toStrictEqual({ ok: true })
      })

      it('is rejected when the receiver takes sender change for itself', () => {
        expect(
          validateMove({
            inputs: [
              { txid: TXID_A, vout: 0 },
              { txid: TXID_B, vout: 1 }
            ],
            outputs: [
              { script: boardScript, value: 149_900 },
              { script: changeScript, value: 1 }
            ],
            paymentScriptsHex: [paymentScriptHex]
          })
        ).toStrictEqual({ ok: false, reason: 'sender change drained' })
      })

      it('is rejected when substitution is disabled', () => {
        expect(
          validateMove({
            disableOutputSubstitution: true,
            outputs: [
              { script: boardScript, value: 50_000 },
              { script: changeScript, value: 49_000 }
            ]
          })
        ).toStrictEqual({ ok: false, reason: 'proposal has no receiver input' })
      })

      it('is rejected when it loses value', () => {
        expect(
          validateMove({
            outputs: [
              { script: boardScript, value: 49_999 },
              { script: changeScript, value: 49_000 }
            ]
          })
        ).toStrictEqual({
          ok: false,
          reason: 'receiver payment amount reduced'
        })
      })

      it('is rejected when the sender change moves too', () => {
        expect(
          validateMove({
            outputs: [
              { script: boardScript, value: 50_000 },
              { script: attackerScript, value: 49_000 }
            ],
            paymentScriptsHex: [paymentScriptHex]
          })
        ).toStrictEqual({ ok: false, reason: 'sender change drained' })
      })

      it('is rejected when another payee could lose its payment', () => {
        expect(
          validateMove({
            inputs: [
              { txid: TXID_A, vout: 0 },
              { txid: TXID_B, vout: 1 }
            ],
            original: buildPsbt({
              inputs: [{ txid: TXID_A, vout: 0 }],
              outputs: [
                { script: paymentScript, value: 50_000 },
                { script: otherPayeeScript, value: 49_000 }
              ]
            }),
            outputs: [
              { script: paymentScript, value: 50_000 },
              { script: attackerScript, value: 49_000 }
            ],
            paymentScriptsHex: [
              paymentScriptHex,
              otherPayeeScript.toString('hex')
            ]
          })
        ).toStrictEqual({
          ok: false,
          reason: 'payment output substituted or removed'
        })
      })
    })
  })
})
