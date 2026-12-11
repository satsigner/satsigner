import type { Href } from 'expo-router'

import type { DetectedContent } from '@/utils/contentDetector'
import { getBitcoinContentHref, getContentHref } from '@/utils/contentProcessor'
import { nostrScannedContentHref } from '@/utils/nostrNavigation'

export type DashboardScanTargets = {
  activeEcashAccountId: string | null
  activeNostrNpub: string | null
  arkAccountIds: string[]
  bitcoinAccountIds: string[]
  hasEcashAccounts: boolean
  lightningConfigured: boolean
}

export function resolveDashboardScanHref(
  content: DetectedContent,
  targets: DashboardScanTargets
): Href | null {
  if (!content.isValid) {
    return null
  }

  switch (content.type) {
    case 'bitcoin_descriptor':
    case 'extended_public_key': {
      return getBitcoinContentHref(content, '')
    }
    case 'psbt':
    case 'bitcoin_transaction': {
      if (targets.bitcoinAccountIds.length === 1) {
        return getBitcoinContentHref(content, targets.bitcoinAccountIds[0])
      }
      return '/signer/bitcoin/accountList'
    }
    case 'bitcoin_address':
    case 'bitcoin_uri': {
      if (targets.bitcoinAccountIds.length === 1) {
        return {
          params: { id: targets.bitcoinAccountIds[0] },
          pathname: '/signer/bitcoin/account/[id]'
        }
      }
      return '/signer/bitcoin/accountList'
    }
    case 'ark_address': {
      if (targets.arkAccountIds.length === 1) {
        return {
          params: { id: targets.arkAccountIds[0] },
          pathname: '/signer/ark/account/[id]/send'
        }
      }
      return {
        params: { action: 'send' },
        pathname: '/signer/ark'
      }
    }
    case 'ecash_token': {
      const href = getContentHref(content, 'ecash')
      if (href) {
        return href
      }
      if (targets.activeEcashAccountId) {
        return `/signer/ecash/account/${targets.activeEcashAccountId}/receive`
      }
      return '/signer/ecash'
    }
    case 'lightning_invoice':
    case 'lnurl':
    case 'lightning_address': {
      if (targets.lightningConfigured) {
        return getContentHref(content, 'lightning') ?? '/signer/lightning/pay'
      }
      if (targets.arkAccountIds.length === 1) {
        return {
          params: { id: targets.arkAccountIds[0] },
          pathname: '/signer/ark/account/[id]/send'
        }
      }
      if (targets.hasEcashAccounts) {
        return getContentHref(content, 'ecash') ?? '/signer/ecash/send'
      }
      return '/signer/lightning/pay'
    }
    case 'lnd_rest_config': {
      return '/signer/lightning/LNDRest'
    }
    case 'lightning_node': {
      return '/signer/lightning/node/open-channel'
    }
    case 'nostr_connect':
    case 'nostr_npub':
    case 'nostr_nprofile':
    case 'nostr_note':
    case 'nostr_nevent': {
      if (targets.activeNostrNpub) {
        return (
          nostrScannedContentHref(targets.activeNostrNpub, content) ??
          '/signer/nostr'
        )
      }
      return '/signer/nostr'
    }
    case 'nostr_nsec': {
      return '/signer/nostr/import'
    }
    default: {
      return null
    }
  }
}
