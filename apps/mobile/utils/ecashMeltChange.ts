import { OutputData } from '@cashu/cashu-ts'
import type {
  HasKeysetKeys,
  OutputDataLike,
  Proof,
  SerializedBlindedSignature
} from '@cashu/cashu-ts'
import { hex } from '@scure/base'

import type { EcashChangeOutput } from '@/types/models/Ecash'

function toChangeOutput({
  blindedMessage: { B_, amount, id },
  blindingFactor,
  secret
}: OutputDataLike): EcashChangeOutput {
  return {
    B_,
    amount,
    blindingFactor: blindingFactor.toString(),
    id,
    secret: hex.encode(secret)
  }
}

/** The mint signs the first outputs, so signature and output share an index. */
function unblindChange(
  signatures: SerializedBlindedSignature[],
  outputs: EcashChangeOutput[],
  keyset: HasKeysetKeys
): Proof[] {
  return outputs
    .slice(0, signatures.length)
    .map(({ B_, amount, blindingFactor, id, secret }, index) =>
      new OutputData(
        { B_, amount, id },
        BigInt(blindingFactor),
        hex.decode(secret)
      ).toProof(signatures[index], keyset)
    )
}

export { toChangeOutput, unblindChange }
