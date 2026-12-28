import { address as bjsAddress, script as bscript } from 'bitcoinjs-lib'
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { ScrollView, useWindowDimensions } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import SSAccountPasswordPrompt from '@/components/SSAccountPasswordPrompt'
import SSAddressDisplay from '@/components/SSAddressDisplay'
import SSAddressExposureCard from '@/components/SSAddressExposureCard'
import SSBubbleChart from '@/components/SSBubbleChart'
import SSButton from '@/components/SSButton'
import SSDetailsList from '@/components/SSDetailsList'
import SSExposureSweepConfirmModal from '@/components/SSExposureSweepConfirmModal'
import SSLabelDetails from '@/components/SSLabelDetails'
import SSModal from '@/components/SSModal'
import SSPinAuth from '@/components/SSPinAuth'
import SSSeparator from '@/components/SSSeparator'
import SSText from '@/components/SSText'
import SSTransactionCard from '@/components/SSTransactionCard'
import { useAccountPasswordPrompt } from '@/hooks/useAccountPasswordPrompt'
import { useAddressExposureSweep } from '@/hooks/useAddressExposureSweep'
import { useDisplayPreferences } from '@/hooks/useDisplayPreferences'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { Address, AddressKeyPair } from '@/types/models/Address'
import type { Utxo } from '@/types/models/Utxo'
import type { AddrSearchParams } from '@/types/navigation/searchParams'
import { getAccountFingerprint } from '@/utils/account'
import { resolveKeySecret } from '@/utils/accountSigning'
import { analyzeAccountExposure } from '@/utils/addressExposure'
import { getAutomaticTagsByTxid } from '@/utils/automaticTags'
import {
  bitcoinjsNetwork,
  getAddressDerivationPath,
  privateKeyHexToWif
} from '@/utils/bitcoin'
import { getSweepableUtxos } from '@/utils/exposureSweep'
import { formatMaskedNumber } from '@/utils/format'
import { getAddressKeyPair } from '@/utils/key'
import { getUtxoOutpoint } from '@/utils/utxo'

function getAddressScriptAsm(address: Address) {
  const addressNetwork = address.network || 'signet'
  try {
    const rawScript = bjsAddress.toOutputScript(
      address.address,
      bitcoinjsNetwork(addressNetwork)
    )
    return bscript.toASM(rawScript)
  } catch {
    return ''
  }
}

function AddressDetails() {
  const display = useDisplayPreferences()
  const passwordPrompt = useAccountPasswordPrompt()
  const { id: accountId, addr } = useLocalSearchParams<AddrSearchParams>()

  const [account, address] = useAccountsStore(
    useShallow((state) => [
      state.accounts.find((account) => account.id === accountId),
      state.accounts
        .find((account) => account.id === accountId)
        ?.addresses.find((address) => address.address === addr)
    ])
  )
  const script = address ? getAddressScriptAsm(address) : ''

  const derivationPath =
    account && address ? getAddressDerivationPath(account, address) : ''

  const transactions = account?.transactions.filter((tx) =>
    address?.transactions.includes(tx.id)
  )
  const addressUtxos = account?.utxos.filter((utxo) =>
    address?.utxos.includes(getUtxoOutpoint(utxo))
  )
  const allAccountUtxos = account?.utxos || []

  const addressUtxoInputs = useMemo(() => addressUtxos || [], [addressUtxos])
  const blockchainHeight = useBlockchainStore(
    (state) => state.lastKnownBlockHeight
  )
  const flagTaprootExposure = useSettingsStore(
    (state) => state.flagTaprootExposure
  )
  const { cancelSweep, confirmSweep, pendingSweep, requestSweep } =
    useAddressExposureSweep(accountId)

  // TODO: move graph logic elsewhere
  const { width, height } = useWindowDimensions()
  const mainLayoutHorizontalPadding = 12
  const GRAPH_HEIGHT = height * 0.44
  const GRAPH_WIDTH = width * ((100 - mainLayoutHorizontalPadding) / 100)

  const [showKeyPinEntry, setShowKeyPinEntry] = useState(false)
  const [addressKeyPair, setAddressKeyPair] = useState<AddressKeyPair | null>(
    null
  )
  const [keyUnavailable, setKeyUnavailable] = useState(false)

  const privateKeyWif =
    addressKeyPair && account
      ? privateKeyHexToWif(addressKeyPair.privateKey, account.network)
      : undefined

  const key = account?.keys[0]

  async function handleRevealKeys() {
    if (!account || !address || !key) {
      return
    }
    try {
      setShowKeyPinEntry(false)
      const secret = await resolveKeySecret({
        account,
        keyIndex: key.index,
        reason: t('accountPassword.reason.export'),
        requestSecrets: passwordPrompt.requestAccountSecrets
      })
      if (!secret) {
        return
      }
      const addressWithDerivationPath: Address = { ...address, derivationPath }
      const pair = getAddressKeyPair(
        secret,
        addressWithDerivationPath,
        account.network
      )
      setAddressKeyPair(pair)
      setKeyUnavailable(!pair)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown reason'
      toast.error(`${t('address.details.key.unableToDecrypt')}: ${reason}`)
    }
    setShowKeyPinEntry(false)
  }

  function handleShowKeyPress() {
    setShowKeyPinEntry(true)
  }

  function handleKeyPinTriesOver() {
    setShowKeyPinEntry(false)
  }

  function handleSignMessagePress() {
    router.navigate(
      `/signer/bitcoin/account/${accountId}/address/${addr}/signMessage`
    )
  }

  function handleVerifyMessagePress() {
    router.navigate(
      `/signer/bitcoin/account/${accountId}/address/${addr}/verifyMessage`
    )
  }

  if (!account || !addr) {
    return <Redirect href="/" />
  }

  const automaticTagsByTxid = getAutomaticTagsByTxid(account)

  if (!address) {
    return <Redirect href={`/signer/bitcoin/account/${accountId}`} />
  }

  const exposureAnalysis = analyzeAccountExposure(account, {
    taprootExposed: flagTaprootExposure
  }).byAddress.get(address.address)
  const sweepableAddressUtxos = getSweepableUtxos(account, addressUtxos ?? [])
  const canSweepAddress =
    account.policyType !== 'watchonly' &&
    sweepableAddressUtxos.length > 0 &&
    (exposureAnalysis?.risk === 'danger' || exposureAnalysis?.risk === 'latent')
  const sweepActionLabel =
    exposureAnalysis?.risk === 'latent'
      ? t('address.exposure.spendAllOnAddress')
      : t('address.exposure.moveToFreshAddress')

  function handleSweepAddress() {
    requestSweep(sweepableAddressUtxos)
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () => (
            <SSText uppercase>{t('address.details.title')}</SSText>
          )
        }}
      />
      <SSExposureSweepConfirmModal
        confirmation={pendingSweep}
        privacyMode={display.privacyMode}
        onConfirm={confirmSweep}
        onCancel={cancelSweep}
      />
      <SSMainLayout style={{ paddingTop: 12 }}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
        >
          <SSVStack>
            <SSVStack>
              <SSText weight="bold" uppercase size="md">
                {t('bitcoin.address')}
              </SSText>
              <SSAddressDisplay address={addr} />
            </SSVStack>
            {exposureAnalysis ? (
              <SSAddressExposureCard
                analysis={exposureAnalysis}
                onSweep={canSweepAddress ? handleSweepAddress : undefined}
                sweepLabel={canSweepAddress ? sweepActionLabel : undefined}
              />
            ) : null}
            <SSSeparator />
            <SSLabelDetails
              label={address.label}
              header={t('common.label').toUpperCase()}
              onPress={() =>
                router.navigate(
                  `/signer/bitcoin/account/${accountId}/address/${addr}/label`
                )
              }
              privacyMode={display.privacyMode}
            />
            <SSSeparator />
            <SSVStack gap="sm">
              <SSDetailsList
                columns={2}
                items={[
                  [
                    t('address.details.balance.confirmed'),
                    formatMaskedNumber(
                      address.summary.balance,
                      display.privacyMode
                    )
                  ],
                  [
                    t('bitcoin.confirmations.unconfirmed'),
                    formatMaskedNumber(
                      address.summary.satsInMempool,
                      display.privacyMode
                    )
                  ],
                  [
                    t('address.details.history.tx'),
                    address?.summary.transactions
                  ],
                  [t('address.details.history.utxo'), address?.summary.utxos]
                ]}
              />
            </SSVStack>
            <SSSeparator />
            {transactions && transactions.length > 0 && (
              <>
                <SSVStack>
                  <SSText uppercase size="md" weight="bold">
                    {t('bitcoin.transactions')}
                  </SSText>
                  <SSVStack gap="none">
                    {transactions.map((tx, index) => (
                      <SSTransactionCard
                        {...display}
                        style={{
                          borderColor: Colors.gray[700],
                          borderTopWidth: index > 0 ? 1 : 0,
                          paddingBottom: 8,
                          paddingHorizontal: 0
                        }}
                        transaction={tx}
                        automaticTags={automaticTagsByTxid.get(tx.id)}
                        key={tx.id}
                        blockHeight={blockchainHeight}
                        onPress={() =>
                          router.navigate(
                            `/signer/bitcoin/account/${accountId}/transaction/${tx.id}`
                          )
                        }
                        onOpenFiatSettings={() =>
                          router.navigate('/settings/features/fiatData')
                        }
                        expand
                      />
                    ))}
                  </SSVStack>
                </SSVStack>
                <SSSeparator />
              </>
            )}
            {addressUtxos &&
              addressUtxos.length > 0 &&
              allAccountUtxos.length > 0 && (
                <>
                  <SSVStack>
                    <SSText uppercase weight="bold" size="md">
                      {t('bitcoin.utxos')}
                    </SSText>
                    <GestureHandlerRootView style={{ flex: 1 }}>
                      <SSBubbleChart
                        utxos={allAccountUtxos}
                        canvasSize={{
                          height: GRAPH_HEIGHT,
                          width: GRAPH_WIDTH
                        }}
                        inputs={addressUtxoInputs}
                        dimUnselected
                        privacyMode={display.privacyMode}
                        onPress={({ txid, vout }: Utxo) =>
                          router.navigate(
                            `/signer/bitcoin/account/${accountId}/transaction/${txid}/utxo/${vout}`
                          )
                        }
                      />
                    </GestureHandlerRootView>
                  </SSVStack>
                  <SSSeparator />
                </>
              )}
            <SSVStack gap="sm">
              <SSText uppercase weight="bold" size="md">
                {t('address.details.encoding.title')}
              </SSText>
              <SSDetailsList
                columns={2}
                items={[
                  [
                    t('address.details.encoding.scriptVersion'),
                    address.scriptVersion
                  ],
                  [t('address.details.encoding.network'), address.network]
                ]}
              />
              <SSVStack gap="xs">
                <SSText uppercase weight="bold">
                  {t('address.details.encoding.script')}
                </SSText>
                <SSText type="mono" uppercase color="muted">
                  {script}
                </SSText>
              </SSVStack>
            </SSVStack>
            <SSSeparator />
            <SSVStack gap="sm">
              <SSText uppercase weight="bold" size="md">
                {t('address.details.derivation.title')}
              </SSText>
              <SSDetailsList
                columns={2}
                items={[
                  [
                    t('address.details.derivation.path'),
                    derivationPath,
                    { variant: 'mono' }
                  ],
                  [t('address.details.derivation.index'), address.index],
                  [
                    t('address.details.derivation.fingerprint'),
                    getAccountFingerprint(account),
                    { variant: 'mono' }
                  ],
                  [t('address.details.derivation.keychain'), address.keychain]
                ]}
              />
            </SSVStack>
            <SSSeparator />
            <SSVStack>
              <SSText uppercase weight="bold" size="md">
                {t('address.details.key.title')}
              </SSText>
              <SSDetailsList
                columns={1}
                items={[
                  [
                    t('address.details.key.public'),
                    addressKeyPair?.publicKey,
                    { copyToClipboard: true, variant: 'mono' }
                  ],
                  [
                    t('address.details.key.private'),
                    addressKeyPair?.privateKey,
                    { copyToClipboard: true, variant: 'mono' }
                  ],
                  [
                    t('address.details.key.privateWif'),
                    privateKeyWif,
                    { copyToClipboard: true, variant: 'mono' }
                  ]
                ]}
              />
              {!addressKeyPair && !keyUnavailable && (
                <SSButton
                  label={t('address.details.key.reveal')}
                  variant="outline"
                  onPress={handleShowKeyPress}
                />
              )}
              {keyUnavailable && (
                <SSText color="muted" size="xs">
                  {t('address.details.key.unavailable')}
                </SSText>
              )}
              {account.policyType === 'singlesig' && (
                <SSButton
                  label={t('address.details.signMessage')}
                  variant="subtle"
                  onPress={handleSignMessagePress}
                />
              )}
              <SSButton
                label={t('address.details.verifyMessage')}
                variant="subtle"
                onPress={handleVerifyMessagePress}
              />
            </SSVStack>
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
      <SSModal
        visible={showKeyPinEntry}
        onClose={() => setShowKeyPinEntry(false)}
      >
        {showKeyPinEntry && (
          <SSPinAuth
            passwordTitle={t('account.enter.password')}
            title={t('account.enter.pin')}
            onSuccess={handleRevealKeys}
            onTriesOver={handleKeyPinTriesOver}
            maxTries={3}
          />
        )}
      </SSModal>
      <SSAccountPasswordPrompt
        error={passwordPrompt.prompt.error}
        locked={passwordPrompt.prompt.locked}
        onCancel={passwordPrompt.cancel}
        onSubmit={passwordPrompt.submit}
        reason={passwordPrompt.prompt.reason}
        submitting={passwordPrompt.prompt.submitting}
        visible={passwordPrompt.prompt.visible}
      />
    </>
  )
}

export default AddressDetails
