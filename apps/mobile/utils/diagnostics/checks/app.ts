import { fetch as fetchNetInfo } from '@react-native-community/netinfo'
import Constants from 'expo-constants'
import { Platform } from 'react-native'

import {
  ANIMATION_INTERVAL_MIN_MS,
  BBQR_PROTOCOL_MAX_PARTS
} from '@/constants/qr'
import { useAccountsStore } from '@/store/accounts'
import { useArkStore } from '@/store/ark'
import { useEcashStore } from '@/store/ecash'
import { useNostrIdentityStore } from '@/store/nostrIdentity'
import { groupBy } from '@/utils/array'

import type { DiagnosticCheck } from '../types'

const appInfoCheck: DiagnosticCheck = {
  category: 'app',
  id: 'appInfo',
  run: (ctx) =>
    Promise.resolve({
      lines: [
        `version ${Constants.expoConfig?.version ?? 'unknown'}`,
        `platform ${Platform.OS} ${String(Platform.Version)}`,
        `bitcoin network ${ctx.network}`
      ],
      status: 'ok'
    })
}

const connectivityCheck: DiagnosticCheck = {
  category: 'app',
  id: 'connectivity',
  async run() {
    const state = await fetchNetInfo()
    const lines = [
      `type ${state.type}`,
      `connected ${String(state.isConnected)}`,
      `internet reachable ${String(state.isInternetReachable)}`
    ]
    if (state.isConnected === false) {
      return { lines, status: 'fail' }
    }
    if (state.isInternetReachable !== true) {
      return { lines, status: 'warn' }
    }
    return { lines, status: 'ok' }
  }
}

const accountsOverviewCheck: DiagnosticCheck = {
  category: 'app',
  id: 'accountsOverview',
  run() {
    const { accounts } = useAccountsStore.getState()
    const byPolicy = groupBy(accounts, (account) => account.policyType)
    const ecashAccounts = Object.keys(useEcashStore.getState().mints).length
    const arkAccounts = useArkStore.getState().accounts.length
    const identities = useNostrIdentityStore.getState().identities.length
    return Promise.resolve({
      lines: [
        `bitcoin accounts ${accounts.length}`,
        ...[...byPolicy].map(
          ([policy, items]) => `  ${policy}: ${items.length}`
        ),
        `ecash accounts ${ecashAccounts}`,
        `ark accounts ${arkAccounts}`,
        `nostr identities ${identities}`
      ],
      status: 'ok'
    })
  }
}

const qrScannerCapabilitiesCheck: DiagnosticCheck = {
  category: 'app',
  id: 'qrScannerCapabilities',
  run() {
    const engine =
      Platform.OS === 'android'
        ? 'ss-qr-scanner (CameraX 1080p + zxing-cpp two-pass)'
        : 'expo-camera (AVFoundation)'
    const maxFps = Math.round(1000 / ANIMATION_INTERVAL_MIN_MS)
    const lines = [
      `engine ${engine}`,
      `protocols UR fountain, UR-deflate, BBQR (max ${BBQR_PROTOCOL_MAX_PARTS} parts), RAW`,
      `animated playback up to ${maxFps} fps (ECL L)`
    ]
    return Promise.resolve({
      lines,
      status: 'ok'
    })
  }
}

const APP_CHECKS = [
  appInfoCheck,
  connectivityCheck,
  accountsOverviewCheck,
  qrScannerCapabilitiesCheck
]

export { APP_CHECKS }
