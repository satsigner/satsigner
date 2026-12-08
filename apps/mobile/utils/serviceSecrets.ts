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
  const decrypted = await aesDecrypt(stored.secret, key, stored.iv)
  const payload = LndSecretPayloadSchema.safeParse(JSON.parse(decrypted))
  return payload.success ? payload.data : null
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
  const decrypted = await aesDecrypt(stored.secret, key, stored.iv)
  const credentials = RpcCredentialsSchema.safeParse(JSON.parse(decrypted))
  return credentials.success ? credentials.data : null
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

async function deleteLndSecretsForWipe(): Promise<boolean> {
  try {
    await deleteLndConfigSecret()
    return true
  } catch {
    return false
  }
}

async function deleteAllRpcCredentialsForWipe(): Promise<boolean> {
  const results = await Promise.allSettled(
    BLOCKCHAIN_NETWORKS.map((network) => deleteRpcCredentialsSecret(network))
  )
  return results.every((result) => result.status === 'fulfilled')
}

async function deleteLndSecretsSafe(): Promise<void> {
  await deleteLndSecretsForWipe()
}

async function deleteAllRpcCredentialsSafe(): Promise<void> {
  await deleteAllRpcCredentialsForWipe()
}

function isSameLndEndpoint(a: LNDConfig, b: LNDConfig): boolean {
  return a.url === b.url
}

function isSameServerEndpoint(
  a: { backend: string; url: string },
  b: { backend: string; url: string }
): boolean {
  return a.backend === b.backend && a.url === b.url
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
    const initialConfig = lightning.config
    const hasPlaintext =
      Boolean(initialConfig.macaroon) || Boolean(initialConfig.cert)
    if (hasPlaintext) {
      const persisted = await encryptAndStoreLndSecrets(initialConfig, pin)
        .then(() => true)
        .catch(() => false)
      // Only rewrite MMKV (stripping legacy plaintext) once encrypted storage succeeded.
      const currentConfig = useLightningStore.getState().config
      if (
        persisted &&
        !isSessionLocked() &&
        currentConfig &&
        isSameLndEndpoint(initialConfig, currentConfig)
      ) {
        useLightningStore.setState({ config: currentConfig })
      }
    } else {
      const loaded = await loadLndSecrets(pin).catch(() => null)
      const currentConfig = useLightningStore.getState().config
      if (
        loaded &&
        !isSessionLocked() &&
        currentConfig &&
        isSameLndEndpoint(initialConfig, currentConfig)
      ) {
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
    const initialServer = useBlockchainStore.getState().configs[network].server
    const plaintext = initialServer.rpcCredentials
    if (plaintext?.username || plaintext?.password) {
      const persisted = await encryptAndStoreRpcCredentials(
        network,
        plaintext,
        pin
      )
        .then(() => true)
        .catch(() => false)
      // Only rewrite MMKV (stripping legacy plaintext) once encrypted storage succeeded.
      const latestBlockchain = useBlockchainStore.getState()
      const currentServer = latestBlockchain.configs[network].server
      if (
        persisted &&
        !isSessionLocked() &&
        isSameServerEndpoint(initialServer, currentServer)
      ) {
        latestBlockchain.updateServer(network, {
          ...currentServer,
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
    const currentServer = latestBlockchain.configs[network].server
    if (!isSameServerEndpoint(initialServer, currentServer)) {
      continue
    }
    latestBlockchain.updateServer(network, {
      ...currentServer,
      rpcCredentials: loaded
    })
  }
}

export {
  deleteAllRpcCredentialsForWipe,
  deleteAllRpcCredentialsSafe,
  deleteLndSecretsForWipe,
  deleteLndSecretsSafe,
  loadLndSecrets,
  loadRpcCredentials,
  migrateAndHydrateServiceSecrets,
  persistLndSecretsSafe,
  persistRpcCredentialsSafe,
  stripLndSecrets
}
