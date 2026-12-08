import { Stack, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconCloseThin } from '@/components/icons'
import SSBitcoinNetworkExplanationLink from '@/components/SSBitcoinNetworkExplanationLink'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSIconButton from '@/components/SSIconButton'
import SSPressable from '@/components/SSPressable'
import SSPublicServerWarningModal from '@/components/SSPublicServerWarningModal'
import SSServerStatusLabel from '@/components/SSServerStatusLabel'
import SSText from '@/components/SSText'
import { servers } from '@/constants/servers'
import { useConnectionTest } from '@/hooks/useConnectionTest'
import useVerifyConnection from '@/hooks/useVerifyConnection'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { useBlockchainStore } from '@/store/blockchain'
import { Colors } from '@/styles'
import type {
  ConnectionTestResult,
  ConnectionTestSuccess
} from '@/types/models/ConnectionTest'
import type { Network, Server } from '@/types/settings/blockchain'
import {
  formatBannerForToast,
  successProbeDescription,
  successToastDescription
} from '@/utils/connectionTestDisplay'
import { trimOnionAddress } from '@/utils/format'
import { isSameServer } from '@/utils/server'
import {
  getNewlySelectedPublicServers,
  getServerPrivacy,
  isOnionUrl
} from '@/utils/serverPrivacy'

const tn = _tn('settings.network.server')

export default function NetworkSettings() {
  const router = useRouter()
  const [
    selectedNetwork,
    configs,
    customServers,
    updateServer,
    removeCustomServer
  ] = useBlockchainStore(
    useShallow((state) => [
      state.selectedNetwork,
      state.configs,
      state.customServers,
      state.updateServer,
      state.removeCustomServer
    ])
  )

  const [connectionStatus] = useVerifyConnection()
  const { connectionMode, connectionTestInterval } =
    configs[selectedNetwork].config
  const [pendingPublicServers, setPendingPublicServers] = useState<Server[]>([])
  const { testing, testConnection } = useConnectionTest()

  const [selectedServers, setSelectedServers] = useState<
    Record<Network, Server>
  >({
    bitcoin: configs.bitcoin.server,
    signet: configs.signet.server,
    testnet: configs.testnet.server
  })

  useFocusEffect(
    useCallback(() => {
      const { configs: nextConfigs } = useBlockchainStore.getState()
      setSelectedServers({
        bitcoin: nextConfigs.bitcoin.server,
        signet: nextConfigs.signet.server,
        testnet: nextConfigs.testnet.server
      })
    }, [])
  )

  const [testingServer, setTestingServer] = useState<string | null>(null)
  /** Persists latest successful probe (tip height and time) for all backends. */
  const [lastProbeBanner, setLastProbeBanner] = useState<string | null>(null)
  /** Electrum server.banner from the last successful probe. */
  const [lastServerBanner, setLastServerBanner] = useState<string | null>(null)

  const networks: Network[] = ['bitcoin', 'testnet', 'signet']

  function handleSelectServer(network: Network, server: Server) {
    setSelectedServers((prev) => ({
      ...prev,
      [network]: server
    }))
  }

  function handleRemove(server: Server) {
    const removed = removeCustomServer(server)
    if (!removed) {
      toast.error(tn('custom.cannotDeleteActive'))
      return
    }
    if (isSameServer(selectedServers[server.network], server)) {
      setSelectedServers((prev) => ({
        ...prev,
        [server.network]: configs[server.network].server
      }))
    }
  }

  function showSuccessToast(server: Server, result: ConnectionTestSuccess) {
    try {
      toast.success(`${server.name} (${server.url})`, {
        description: successToastDescription(result)
      })
    } catch {
      // Avoid crashing if sonner handler was ever invalid; banner still shows tip.
    }
  }

  function applyTestResult(server: Server, result: ConnectionTestResult) {
    if (!result.success) {
      const errorMessage = result.error || tn('tester.failed')
      toast.error(`${server.name} (${server.url})`, {
        description: errorMessage
      })
      setTestingServer(null)
      return
    }

    const probeLine = successProbeDescription(result)
    setLastProbeBanner(
      `${server.name} (${trimOnionAddress(server.url)}): ${tn(
        'tester.success'
      )} — ${probeLine}`
    )
    setLastServerBanner(result.banner?.trim() ? result.banner.trim() : null)

    showSuccessToast(server, result)
    setTestingServer(null)
  }

  async function handleTestConnection(server: Server) {
    setTestingServer(server.url)
    setLastProbeBanner(null)
    setLastServerBanner(null)

    try {
      const result = await testConnection(
        server.url,
        server.backend,
        server.network,
        server.proxy,
        server.rpcCredentials
      )
      applyTestResult(server, result)
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : tn('tester.error')
      toast.error(`${server.name} (${server.url})`, {
        description: errorMessage
      })
      setTestingServer(null)
    }
  }

  function isActiveServer(network: Network, server: Server) {
    return (
      network === selectedNetwork &&
      isSameServer(server, selectedServers[network]) &&
      isSameServer(server, configs[selectedNetwork].server)
    )
  }

  function commitSelectedServers() {
    updateServer('bitcoin', selectedServers['bitcoin'])
    updateServer('testnet', selectedServers['testnet'])
    updateServer('signet', selectedServers['signet'])
    router.back()
  }

  function handleOnSave() {
    const currentServers = {
      bitcoin: configs.bitcoin.server,
      signet: configs.signet.server,
      testnet: configs.testnet.server
    }
    const publicServers = getNewlySelectedPublicServers(
      currentServers,
      selectedServers
    )
    if (publicServers.length > 0) {
      setPendingPublicServers(publicServers)
      return
    }
    commitSelectedServers()
  }

  function handleConfirmPublicServers() {
    setPendingPublicServers([])
    commitSelectedServers()
  }

  function handleCancelPublicServers() {
    setPendingPublicServers([])
  }

  function handleEditCustomServer(network: Network, server: Server) {
    router.push(`./${network}?editUrl=${encodeURIComponent(server.url)}`)
  }

  return (
    <SSMainLayout style={{ flex: 1, paddingTop: 0 }}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{tn('title')}</SSText>
        }}
      />
      <SSVStack style={{ flex: 1, minHeight: 0 }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <SSBitcoinNetworkExplanationLink
            onPress={() => router.navigate('/settings/network/comparison')}
          />
          <SSVStack gap="xs" style={{ marginTop: 12 }}>
            <SSText color="muted" size="xs">
              {tn('privacy.legend')}
            </SSText>
            {connectionMode !== 'manual' && (
              <SSText color="muted" size="xs">
                {tn('status.help', { seconds: connectionTestInterval })}
              </SSText>
            )}
          </SSVStack>
          <SSVStack gap="xl" style={{ marginTop: 20 }}>
            {networks.map((network) => (
              <SSVStack gap="md" key={network}>
                <SSVStack gap="none">
                  <SSText
                    uppercase
                    weight="light"
                    size="xl"
                    style={{ letterSpacing: 2.5 }}
                  >
                    {t(`bitcoin.network.${network}`)}
                  </SSText>
                  <SSText color="muted">{tn(`type.${network}`)}</SSText>
                </SSVStack>
                <SSVStack gap="md">
                  <SSVStack gap="sm">
                    {[...servers, ...customServers]
                      .filter((server) => server.network === network)
                      .map((server, index) => (
                        <SSHStack
                          key={index}
                          justifyBetween
                          style={{
                            alignItems: 'center',
                            alignSelf: 'stretch',
                            minHeight: 48,
                            overflow: 'hidden'
                          }}
                        >
                          <SSHStack
                            gap="sm"
                            style={{
                              alignItems: 'flex-start',
                              flex: 1,
                              minWidth: 0
                            }}
                          >
                            <SSCheckbox
                              onPress={() =>
                                handleSelectServer(network, server)
                              }
                              selected={
                                isSameServer(
                                  selectedServers[network],
                                  server
                                ) &&
                                selectedServers[network].network ===
                                  server.network
                              }
                            />
                            <SSPressable
                              onPress={() =>
                                customServers.includes(server)
                                  ? handleEditCustomServer(network, server)
                                  : handleSelectServer(network, server)
                              }
                              style={{ flex: 1, minWidth: 0 }}
                              activeOpacity={0.7}
                            >
                              <SSVStack gap="none" style={{ flex: 1 }}>
                                <SSHStack
                                  gap="xs"
                                  style={{ alignItems: 'center' }}
                                >
                                  <SSText
                                    style={{
                                      lineHeight: 16,
                                      textTransform: 'capitalize'
                                    }}
                                    size="md"
                                  >
                                    {server.name}
                                  </SSText>
                                  <SSText
                                    style={{
                                      lineHeight: 16,
                                      ...(server.backend !== 'rpc' && {
                                        textTransform: 'capitalize'
                                      })
                                    }}
                                    size="md"
                                    color="muted"
                                  >
                                    {server.backend === 'rpc'
                                      ? 'RPC'
                                      : server.backend}
                                  </SSText>
                                </SSHStack>
                                <SSServerStatusLabel
                                  isOnion={isOnionUrl(server.url)}
                                  privacy={getServerPrivacy(server)}
                                  status={
                                    isActiveServer(network, server)
                                      ? connectionStatus
                                      : undefined
                                  }
                                />
                                <SSHStack gap="xs">
                                  <SSText
                                    style={{ lineHeight: 14 }}
                                    color="muted"
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                  >
                                    {trimOnionAddress(server.url)}
                                  </SSText>
                                </SSHStack>
                              </SSVStack>
                            </SSPressable>
                          </SSHStack>
                          {customServers.includes(server) && (
                            <SSIconButton
                              style={{
                                borderColor: Colors.gray[600],
                                borderRadius: 400,
                                borderWidth: 1,
                                marginLeft: 8,
                                padding: 6
                              }}
                              onPress={() => handleRemove(server)}
                            >
                              <SSIconCloseThin
                                color={Colors.gray[200]}
                                width={10}
                                height={10}
                              />
                            </SSIconButton>
                          )}
                        </SSHStack>
                      ))}
                  </SSVStack>
                  <SSHStack gap="sm" style={{ marginBottom: 8, marginTop: 12 }}>
                    <SSButton
                      label={tn('custom.add').toUpperCase()}
                      onPress={() => router.push(`./${network}`)}
                      style={{ flex: 1 }}
                      variant="subtle"
                    />
                    <SSButton
                      variant="subtle"
                      label={t('settings.network.server.test').toUpperCase()}
                      onPress={() =>
                        handleTestConnection(selectedServers[network])
                      }
                      loading={
                        testing &&
                        testingServer === selectedServers[network].url
                      }
                      disabled={
                        testing &&
                        testingServer === selectedServers[network].url
                      }
                      style={{ flex: 1 }}
                    />
                  </SSHStack>
                </SSVStack>
              </SSVStack>
            ))}
          </SSVStack>
        </ScrollView>
        <SSVStack gap="md" style={{ flexShrink: 0, paddingTop: 16 }}>
          {lastProbeBanner ? (
            <SSVStack gap="xs">
              <SSText
                center
                color="muted"
                size="xs"
                style={{ paddingHorizontal: 8 }}
              >
                {lastProbeBanner}
              </SSText>
              {lastServerBanner ? (
                <SSVStack gap="none" style={{ paddingHorizontal: 8 }}>
                  <SSText center color="muted" size="xxs" uppercase>
                    {tn('tester.banner')}
                  </SSText>
                  <SSText center color="muted" size="xs" type="mono">
                    {formatBannerForToast(lastServerBanner)}
                  </SSText>
                </SSVStack>
              ) : null}
            </SSVStack>
          ) : null}
          <SSButton
            variant="secondary"
            label={t('common.save')}
            onPress={() => handleOnSave()}
          />
          <SSButton
            variant="ghost"
            label={t('common.cancel')}
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSVStack>
      <SSPublicServerWarningModal
        visible={pendingPublicServers.length > 0}
        serverName={pendingPublicServers
          .map((server) => server.name)
          .join(', ')}
        onConfirm={handleConfirmPublicServers}
        onCancel={handleCancelPublicServers}
      />
    </SSMainLayout>
  )
}
