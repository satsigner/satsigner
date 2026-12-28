import * as bitcoinjs from 'bitcoinjs-lib'

/**
 * Whether a payjoin that only spends the sender's inputs keeps its txid once
 * the sender signs it. A legacy or P2SH-wrapped input ends up with a scriptSig,
 * which is part of the txid; a native segwit input never does.
 */
function isSenderOnlyPayjoinTxidStable(senderTx: ArrayBuffer | undefined) {
  if (!senderTx) {
    return false
  }
  const { ins } = bitcoinjs.Transaction.fromBuffer(Buffer.from(senderTx))
  return ins.length > 0 && ins.every((input) => input.script.length === 0)
}

export { isSenderOnlyPayjoinTxidStable }
