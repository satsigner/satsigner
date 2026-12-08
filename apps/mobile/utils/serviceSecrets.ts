import { z } from 'zod'

import {
  deleteLndConfigSecret,
  deleteRpcCredentialsSecret,
  getLndConfigSecret,
  getRpcCredentialsSecret,
  storeLndConfigSecret,
  storeRpcCredentialsSecret
} from '@/storage/encrypted'
import type { LNDConfig } from '@/types/models/Lightning'
import { RpcCredentialsSchema } from '@/types/settings/blockchain'
import type { Network, RpcCredentials } from '@/types/settings/blockchain'
import { aesDecrypt, aesEncrypt, randomIv } from '@/utils/crypto'
import { getPin } from '@/utils/pin'
import { withFallback } from '@/utils/schema'

const BLOCKCHAIN_NETWORKS: Network[] = ['bitcoin', 'testnet', 'signet']

/**
 * Encrypted LND pairing secrets. Older BTCPay-style pairings stored no cert;
 * those load with an empty cert, which falls back to system TLS trust.
 */
const LndSecretPayloadSchema = z.object({
  cert: withFallback(z.string(), ''),
  macaroon: z.string()
})

type LndSecretPayload = z.infer<typeof LndSecretPayloadSchema>

function stripLndSecrets(config: LNDConfig): LNDConfig {
  return {
    ...config,
    cert: '',
    macaroon: ''
  }
}

async function encryptAndStoreLndSecrets(
  config: LNDConfig,
  pin?: string
): Promise<void> {
  if (!config.macaroon && !config.cert) {
    await deleteLndConfigSecret()
    return
  }
  const key = pin ?? (await getPin())
  const iv = randomIv()
  const payload: LndSecretPayload = {
    cert: config.cert,
    macaroon: config.macaroon
  }
  const ciphertext = await aesEncrypt(JSON.stringify(payload), key, iv)
  await storeLndConfigSecret(ciphertext, iv)
}

async function loadLndSecrets(pin?: string): Promise<LndSecretPayload | null> {
  const stored = await getLndConfigSecret()
  if (!stored) {
    return null
  }
  const key = pin ?? (await getPin())
  try {
    const decrypted = await aesDecrypt(stored.secret, key, stored.iv)
    const payload = LndSecretPayloadSchema.safeParse(JSON.parse(decrypted))
    return payload.success ? payload.data : null
  } catch {
    return null
  }
}

async function encryptAndStoreRpcCredentials(
  network: Network,
  credentials: RpcCredentials,
  pin?: string
): Promise<void> {
  if (!credentials.username && !credentials.password) {
    await deleteRpcCredentialsSecret(network)
    return
  }
  const key = pin ?? (await getPin())
  const iv = randomIv()
  const ciphertext = await aesEncrypt(JSON.stringify(credentials), key, iv)
  await storeRpcCredentialsSecret(network, ciphertext, iv)
}

async function loadRpcCredentials(
  network: Network,
  pin?: string
): Promise<RpcCredentials | null> {
  const stored = await getRpcCredentialsSecret(network)
  if (!stored) {
    return null
  }
  const key = pin ?? (await getPin())
  try {
    const decrypted = await aesDecrypt(stored.secret, key, stored.iv)
    const credentials = RpcCredentialsSchema.safeParse(JSON.parse(decrypted))
    return credentials.success ? credentials.data : null
  } catch {
    return null
  }
}

async function persistLndSecretsSafe(config: LNDConfig): Promise<void> {
  try {
    await encryptAndStoreLndSecrets(config)
  } catch {
    // best-effort from sync store actions
  }
}

async function persistRpcCredentialsSafe(
  network: Network,
  credentials: RpcCredentials
): Promise<void> {
  try {
    await encryptAndStoreRpcCredentials(network, credentials)
  } catch {
    // best-effort from sync store actions
  }
}

async function deleteLndSecretsSafe(): Promise<void> {
  try {
    await deleteLndConfigSecret()
  } catch {
    // best-effort cleanup
  }
}

async function deleteAllRpcCredentialsSafe(): Promise<void> {
  for (const network of BLOCKCHAIN_NETWORKS) {
    try {
      await deleteRpcCredentialsSecret(network)
    } catch {
      // best-effort cleanup
    }
  }
}

/**
 * Move plaintext LND/RPC secrets from MMKV into PIN-encrypted SecureStore and
 * hydrate them into in-memory store state for the unlocked session.
 */
async function migrateAndHydrateServiceSecrets(): Promise<void> {
  let pin: string
  try {
    pin = await getPin()
  } catch {
    return
  }

  const { useAuthStore } = await import('@/store/auth')
  const { useLightningStore } = await import('@/store/lightning')
  const { useBlockchainStore } = await import('@/store/blockchain')

  const isSessionLocked = () => {
    const { lockTriggered, requiresAuth, skipPin } = useAuthStore.getState()
    return requiresAuth && lockTriggered && !skipPin
  }

  const lightning = useLightningStore.getState()
  if (lightning.config) {
    const hasPlaintext =
      Boolean(lightning.config.macaroon) || Boolean(lightning.config.cert)
    if (hasPlaintext) {
      await encryptAndStoreLndSecrets(lightning.config, pin).catch(
        () => undefined
      )
      // Re-set so persist middleware rewrites MMKV without secrets.
      const currentConfig = useLightningStore.getState().config
      if (!isSessionLocked() && currentConfig) {
        useLightningStore.setState({ config: currentConfig })
      }
    } else {
      const loaded = await loadLndSecrets(pin).catch(() => null)
      const currentConfig = useLightningStore.getState().config
      if (loaded && !isSessionLocked() && currentConfig) {
        useLightningStore.setState({
          config: {
            ...currentConfig,
            cert: loaded.cert,
            macaroon: loaded.macaroon
          }
        })
      }
    }
  }

  for (const network of BLOCKCHAIN_NETWORKS) {
    if (isSessionLocked()) {
      return
    }
    const { server } = useBlockchainStore.getState().configs[network]
    const plaintext = server.rpcCredentials
    if (plaintext?.username || plaintext?.password) {
      await encryptAndStoreRpcCredentials(network, plaintext, pin).catch(
        () => undefined
      )
      // Re-set so persist middleware rewrites MMKV without credentials.
      const latestBlockchain = useBlockchainStore.getState()
      if (!isSessionLocked()) {
        latestBlockchain.updateServer(network, {
          ...latestBlockchain.configs[network].server,
          rpcCredentials: plaintext
        })
      }
      continue
    }
    const loaded = await loadRpcCredentials(network, pin).catch(() => null)
    if (!loaded || isSessionLocked()) {
      continue
    }
    const latestBlockchain = useBlockchainStore.getState()
    latestBlockchain.updateServer(network, {
      ...latestBlockchain.configs[network].server,
      rpcCredentials: loaded
    })
  }
}

export {
  deleteAllRpcCredentialsSafe,
  deleteLndSecretsSafe,
  loadLndSecrets,
  loadRpcCredentials,
  migrateAndHydrateServiceSecrets,
  persistLndSecretsSafe,
  persistRpcCredentialsSafe,
  stripLndSecrets
}
