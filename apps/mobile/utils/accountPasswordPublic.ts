import { getPublicDescriptorsForAccount } from '@/api/bdk'
import type { Account, Key, UnlockedSecret } from '@/types/models/Account'
import type { PublicFieldsResolver } from '@/utils/accountPassword'
import type {
  PublicSecretFields,
  WalletDescriptors
} from '@/utils/accountPasswordEnvelope'
import { appNetworkToBdkNetwork } from '@/utils/bitcoin'
import { getKeyExtendedPublicKey } from '@/utils/key'

/**
 * What a locked key keeps readable: its xpub and fingerprint (multisig
 * descriptors and exports need them) and, for a singlesig account, the
 * wallet's public receive and change descriptors.
 */
function publicFieldsResolver(
  account: Pick<Account, 'network' | 'policyType'>
): PublicFieldsResolver {
  const bdkNetwork = appNetworkToBdkNetwork(account.network)
  return async (key: Key, secret: UnlockedSecret) => {
    const unlockedKey = { ...key, secret }
    const extendedPublicKey =
      (await getKeyExtendedPublicKey(unlockedKey, bdkNetwork)) || undefined
    const fingerprint = secret.fingerprint ?? key.fingerprint
    if (account.policyType !== 'singlesig') {
      return {
        publicFields: { extendedPublicKey, fingerprint },
        walletDescriptors: undefined
      }
    }
    const walletDescriptors: WalletDescriptors | null =
      getPublicDescriptorsForAccount({ keys: [unlockedKey] }, bdkNetwork)
    if (!walletDescriptors) {
      throw new Error('Could not derive the public descriptors of this key')
    }
    // The receive descriptor is what Export Descriptor shows first.
    const publicFields: PublicSecretFields = {
      extendedPublicKey,
      externalDescriptor: walletDescriptors[0],
      fingerprint
    }
    return { publicFields, walletDescriptors }
  }
}

export { publicFieldsResolver }
