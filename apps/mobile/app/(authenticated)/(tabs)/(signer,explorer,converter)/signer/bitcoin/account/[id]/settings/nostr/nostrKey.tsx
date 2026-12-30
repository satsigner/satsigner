import * as Clipboard from 'expo-clipboard'
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { NostrAPI } from '@/api/nostr'
import SSIconEyeOff from '@/components/icons/SSIconEyeOff'
import SSIconEyeOn from '@/components/icons/SSIconEyeOn'
import SSButton from '@/components/SSButton'
import SSTextClipboard from '@/components/SSClipboardCopy'
import SSModal from '@/components/SSModal'
import SSRemoteImage from '@/components/SSRemoteImage'
import SSScreenCaptureGuard from '@/components/SSScreenCaptureGuard'
import SSSeedQR from '@/components/SSSeedQR'
import SSShareableQR from '@/components/SSShareableQR'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { NOSTR_FALLBACK_NPUB_COLOR } from '@/constants/nostr'
import { announceNostrDevice } from '@/hooks/useNostrDeviceAnnouncement'
import useNostrSync from '@/hooks/useNostrSync'
import { useServiceAccess } from '@/hooks/useServiceAccess'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors, Typography } from '@/styles'
import type { NostrKind0Profile } from '@/types/models/Nostr'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import { NostrNoRelaysError } from '@/utils/errors'
import { deriveNpubFromNsec, generateColorFromNpub } from '@/utils/nostr'
import { generateDeviceNostrKeysFromSeed } from '@/utils/nostrIdentity'
import {
  hasCommonNostrKeys,
  kind0ProfileWithContent
} from '@/utils/nostrSyncSettings'

const COMMON_KEYS_LOAD_TIMEOUT_MS = 45_000

type QrModalContent = {
  type: 'npub' | 'nsec'
  value: string
}

function findAccount(accountId: string) {
  return useAccountsStore
    .getState()
    .accounts.find((account) => account.id === accountId)
}

async function readTrimmedClipboardText() {
  const text = await Clipboard.getStringAsync()
  return text?.trim() ?? ''
}

function withCommonKeysLoadTimeout<T>(generation: Promise<T>) {
  return Promise.race([
    generation,
    new Promise<undefined>((_resolve, reject) => {
      setTimeout(() => {
        reject(new Error(t('account.nostrSync.commonKeysTimeout')))
      }, COMMON_KEYS_LOAD_TIMEOUT_MS)
    })
  ])
}

function NostrKeys() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()

  const [account, updateAccountNostr] = useAccountsStore(
    useShallow((state) => [
      state.accounts.find((_account) => _account.id === accountId),
      state.updateAccountNostr
    ])
  )
  const isNostrAllowed = useServiceAccess('nostr', account?.network)

  const { generateCommonNostrKeys } = useNostrSync()

  const [deviceNsec, setNsec] = useState<string>(
    account?.nostr?.deviceNsec ?? ''
  )
  const [deviceMnemonic, setDeviceMnemonic] = useState(
    account?.nostr?.deviceMnemonic ?? ''
  )
  const [nsecRevealed, setNsecRevealed] = useState(false)
  const [seedRevealed, setSeedRevealed] = useState(false)
  const [seedQrVisible, setSeedQrVisible] = useState(false)
  const [commonNsecRevealed, setCommonNsecRevealed] = useState(false)
  const [loadingCommonKeys, setLoadingCommonKeys] = useState(
    () => !(account?.nostr?.commonNsec && account?.nostr?.commonNpub)
  )
  const [commonKeysError, setCommonKeysError] = useState<string | null>(null)
  const commonKeysLoadRef = useRef(false)

  const derivedNpub = useMemo(
    () => deriveNpubFromNsec(deviceNsec.trim()),
    [deviceNsec]
  )

  const deviceColor = derivedNpub
    ? generateColorFromNpub(derivedNpub)
    : NOSTR_FALLBACK_NPUB_COLOR
  const [qrModal, setQrModal] = useState<QrModalContent | null>(null)
  const deviceNpubForProfile = account?.nostr?.deviceNpub ?? derivedNpub
  const [kind0Profile, setKind0Profile] = useState<NostrKind0Profile | null>(
    () => {
      if (account?.nostr?.deviceDisplayName || account?.nostr?.devicePicture) {
        return {
          displayName: account.nostr.deviceDisplayName,
          picture: account.nostr.devicePicture
        }
      }
      const fromNpub =
        deviceNpubForProfile &&
        account?.nostr?.npubProfiles?.[deviceNpubForProfile]
      return fromNpub && (fromNpub.displayName || fromNpub.picture)
        ? { displayName: fromNpub.displayName, picture: fromNpub.picture }
        : null
    }
  )
  const [loadingFetchKind0, setLoadingFetchKind0] = useState(false)

  const storedDeviceNsec = account?.nostr?.deviceNsec ?? ''
  useEffect(() => {
    setNsec(storedDeviceNsec)
  }, [accountId, storedDeviceNsec])

  useEffect(() => {
    if (account?.nostr?.deviceDisplayName || account?.nostr?.devicePicture) {
      setKind0Profile({
        displayName: account.nostr.deviceDisplayName,
        picture: account.nostr.devicePicture
      })
    } else if (
      deviceNpubForProfile &&
      account?.nostr?.npubProfiles?.[deviceNpubForProfile]
    ) {
      const p = account.nostr.npubProfiles[deviceNpubForProfile]
      if (p?.displayName || p?.picture) {
        setKind0Profile({
          displayName: p.displayName,
          picture: p.picture
        })
      }
    }
  }, [
    account?.nostr?.deviceDisplayName,
    account?.nostr?.devicePicture,
    account?.nostr?.npubProfiles,
    deviceNpubForProfile
  ])

  async function fetchKind0Profile() {
    if (loadingFetchKind0) {
      return
    }

    // Show feedback when we can't fetch: no device key, sync off, or no relays
    if (!derivedNpub) {
      toast.error(t('account.nostrSync.fetchKind0NoRelay'))
      return
    }
    if (!account?.nostr?.autoSync) {
      toast.error(t('account.nostrSync.fetchKind0NoRelay'))
      return
    }
    const relays = account.nostr.relays ?? []
    if (relays.length === 0) {
      toast.error(t('account.nostrSync.fetchKind0NoRelay'))
      return
    }

    setLoadingFetchKind0(true)
    try {
      const api = new NostrAPI(relays)
      const fetchedProfile = await api.refetchKind0(derivedNpub)
      const profile = kind0ProfileWithContent(fetchedProfile)
      if (profile) {
        setKind0Profile(profile)
        const npubProfiles = {
          ...account.nostr.npubProfiles,
          [derivedNpub]: {
            displayName: profile.displayName,
            picture: profile.picture
          }
        }
        updateAccountNostr(account.id, {
          deviceDisplayName: profile.displayName,
          devicePicture: profile.picture,
          lastUpdated: new Date(),
          npubProfiles
        })
        toast.success(t('account.nostrSync.fetchKind0Success'))
      } else {
        toast.info(t('account.nostrSync.fetchKind0NotFound'))
      }
    } catch (error) {
      toast.error(
        error instanceof NostrNoRelaysError
          ? t('account.nostrSync.fetchKind0NoRelay')
          : t('account.nostrSync.fetchKind0Error')
      )
    }
    setLoadingFetchKind0(false)
  }

  const loadCommonNostrKeys = useCallback(async () => {
    if (commonKeysLoadRef.current || !accountId) {
      return
    }

    const acc = findAccount(accountId)
    if (!acc?.nostr) {
      setLoadingCommonKeys(false)
      return
    }
    if (acc.nostr.commonNsec || acc.nostr.commonNpub) {
      setLoadingCommonKeys(false)
      return
    }

    commonKeysLoadRef.current = true
    setCommonKeysError(null)
    setLoadingCommonKeys(true)
    try {
      const keys = await withCommonKeysLoadTimeout(generateCommonNostrKeys(acc))
      if (hasCommonNostrKeys(keys)) {
        updateAccountNostr(acc.id, {
          commonNpub: keys.commonNpub,
          commonNsec: keys.commonNsec,
          lastUpdated: new Date()
        })
      } else {
        setCommonKeysError(t('account.nostrSync.commonKeysLoadError'))
      }
    } catch (error) {
      setCommonKeysError(
        error instanceof Error
          ? error.message
          : t('account.nostrSync.commonKeysLoadError')
      )
    }
    commonKeysLoadRef.current = false
    setLoadingCommonKeys(false)
  }, [accountId, generateCommonNostrKeys, updateAccountNostr])

  useEffect(() => {
    if (!accountId || !account || account.nostr) {
      return
    }
    updateAccountNostr(accountId, {
      autoSync: false,
      commonNpub: '',
      commonNsec: '',
      deviceNpub: '',
      deviceNsec: '',
      dms: [],
      lastUpdated: new Date(),
      relays: [],
      syncStart: new Date(),
      trustedMemberDevices: []
    })
  }, [account, accountId, updateAccountNostr])

  useEffect(() => {
    if (
      !accountId ||
      !account?.nostr ||
      account.nostr.commonNsec ||
      account.nostr.commonNpub
    ) {
      return
    }
    loadCommonNostrKeys()
  }, [
    account?.nostr?.commonNpub,
    account?.nostr?.commonNsec,
    account?.nostr,
    accountId,
    loadCommonNostrKeys
  ])

  useEffect(() => {
    if (account?.nostr?.commonNsec && account?.nostr?.commonNpub) {
      setLoadingCommonKeys(false)
      setCommonKeysError(null)
    }
  }, [account?.nostr?.commonNpub, account?.nostr?.commonNsec])

  useEffect(() => {
    if (account?.nostr?.deviceNsec) {
      setNsec(account.nostr.deviceNsec)
    }
    setDeviceMnemonic(account?.nostr?.deviceMnemonic ?? '')
  }, [account?.nostr?.deviceMnemonic, account?.nostr?.deviceNsec])

  function generateNewNsec() {
    try {
      const keys = generateDeviceNostrKeysFromSeed()
      setNsec(keys.nsec)
      setDeviceMnemonic(keys.mnemonic)
      setNsecRevealed(true)
      setSeedRevealed(false)
    } catch {
      toast.error(t('account.nostrSync.errorGenerateDeviceKeys'))
    }
  }

  async function pasteNsec() {
    try {
      const pastedNsec = await readTrimmedClipboardText()
      if (!pastedNsec) {
        toast.error(t('common.error.noClipboardData'))
        return
      }
      setNsec(pastedNsec)
      setDeviceMnemonic('')
      setSeedRevealed(false)
      toast.success(t('common.success.dataPasted'))
    } catch {
      toast.error(t('common.error.pasteFromClipboard'))
    }
  }

  function handleNsecChange(text: string) {
    setNsec(text)
    if (deviceMnemonic) {
      setDeviceMnemonic('')
      setSeedRevealed(false)
    }
  }

  function saveChanges() {
    if (!accountId) {
      return
    }

    const latest = findAccount(accountId)
    if (!latest?.nostr) {
      return
    }

    const trimmed = deviceNsec.trim()
    const npub = deriveNpubFromNsec(trimmed)
    if (!trimmed || !npub) {
      toast.error(t('account.nostrSync.invalidDeviceNsec'))
      return
    }

    const base = latest.nostr
    const prevNsec = (base.deviceNsec ?? '').trim()
    const nsecChanged = prevNsec !== trimmed

    const updates: Parameters<typeof updateAccountNostr>[1] = {
      ...base,
      deviceMnemonic: deviceMnemonic.trim() || '',
      deviceNpub: npub,
      deviceNsec: trimmed,
      lastUpdated: new Date()
    }
    if (nsecChanged) {
      updates.deviceDisplayName = undefined
      updates.devicePicture = undefined
      const profiles = { ...base.npubProfiles }
      if (base.deviceNpub) {
        delete profiles[base.deviceNpub]
      }
      delete profiles[npub]
      updates.npubProfiles =
        Object.keys(profiles).length > 0 ? profiles : undefined
    } else if (kind0Profile) {
      updates.deviceDisplayName = kind0Profile.displayName
      updates.devicePicture = kind0Profile.picture
    }
    updateAccountNostr(accountId, updates)
    if (nsecChanged && isNostrAllowed) {
      void announceNostrDevice(findAccount(accountId))
    }
    toast.success(t('account.nostrSync.keysSaved'))
    router.back()
  }

  function clearKind0Profile() {
    if (!accountId || !account?.nostr) {
      return
    }
    setKind0Profile(null)
    const profiles = { ...account.nostr.npubProfiles }
    if (derivedNpub) {
      delete profiles[derivedNpub]
    }
    updateAccountNostr(accountId, {
      deviceDisplayName: undefined,
      devicePicture: undefined,
      lastUpdated: new Date(),
      npubProfiles: Object.keys(profiles).length > 0 ? profiles : undefined
    })
    toast.success(t('account.nostrSync.clearKind0Success'))
  }

  if (!accountId || !account) {
    return <Redirect href="/" />
  }

  const isSecretRevealed = nsecRevealed || seedRevealed || commonNsecRevealed

  return (
    <SSMainLayout style={styles.mainLayout}>
      {isSecretRevealed && <SSScreenCaptureGuard />}
      <Stack.Screen
        options={{
          headerRight: () => null,
          headerTitle: () => (
            <SSHStack gap="sm">
              <SSText uppercase>{account.name}</SSText>
              {account.policyType === 'watchonly' && (
                <SSIconEyeOn stroke="#fff" height={16} width={16} />
              )}
            </SSHStack>
          )
        }}
      />
      <SSVStack style={styles.pageContainer}>
        <SSScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <SSVStack gap="lg">
            <SSVStack gap="sm">
              <SSText center>{t('account.nostrSync.commonNostrKeys')}</SSText>
              <SSVStack gap="xxs" style={styles.keysContainer}>
                {account.nostr?.commonNsec && account.nostr?.commonNpub ? (
                  <>
                    <SSVStack gap="xxs">
                      <SSText color="muted" center>
                        {t('account.nostrSync.nsec')}
                      </SSText>
                      {commonNsecRevealed ? (
                        <>
                          <SSTextClipboard text={account.nostr.commonNsec}>
                            <SSText
                              center
                              size="xl"
                              type="mono"
                              style={styles.keyText}
                              selectable
                            >
                              {`${account.nostr.commonNsec.slice(0, 12)}...${account.nostr.commonNsec.slice(-4)}`}
                            </SSText>
                          </SSTextClipboard>
                          <Pressable
                            onPress={() => setCommonNsecRevealed(false)}
                            style={styles.revealRow}
                          >
                            <SSIconEyeOn
                              stroke={Colors.white}
                              height={18}
                              width={18}
                            />
                            <SSText color="muted">
                              {t('account.nostrSync.hideNsec')}
                            </SSText>
                          </Pressable>
                        </>
                      ) : (
                        <Pressable
                          onPress={() => setCommonNsecRevealed(true)}
                          style={styles.revealRow}
                        >
                          <SSText
                            center
                            size="xl"
                            type="mono"
                            style={styles.keyText}
                          >
                            ••••••••••••••••
                          </SSText>
                          <SSIconEyeOff height={18} width={18} />
                        </Pressable>
                      )}
                    </SSVStack>
                    <SSVStack gap="xxs">
                      <SSText color="muted" center>
                        {t('account.nostrSync.npub')}
                      </SSText>
                      <SSTextClipboard text={account.nostr.commonNpub}>
                        <SSText
                          center
                          size="xl"
                          type="mono"
                          style={styles.keyText}
                          selectable
                        >
                          {`${account.nostr.commonNpub.slice(0, 12)}...${account.nostr.commonNpub.slice(-4)}`}
                        </SSText>
                      </SSTextClipboard>
                    </SSVStack>
                  </>
                ) : loadingCommonKeys ? (
                  <SSHStack style={styles.keyContainerLoading} gap="sm">
                    <ActivityIndicator color={Colors.white} />
                    <SSText uppercase color="white">
                      {t('account.nostrSync.loadingKeys')}
                    </SSText>
                  </SSHStack>
                ) : (
                  <SSVStack gap="sm" style={styles.keyContainerLoading}>
                    <SSText center color="muted">
                      {commonKeysError ??
                        t('account.nostrSync.commonKeysLoadError')}
                    </SSText>
                    <SSButton
                      variant="default"
                      label={t('account.nostrSync.retryLoadCommonKeys')}
                      onPress={async () => {
                        commonKeysLoadRef.current = false
                        await loadCommonNostrKeys()
                      }}
                    />
                  </SSVStack>
                )}
              </SSVStack>
            </SSVStack>
            <SSVStack gap="sm">
              <SSText center>{t('account.nostrSync.deviceKeys')}</SSText>
              <SSVStack gap="xxs" style={styles.keysContainer}>
                <SSVStack gap="xxs">
                  {kind0Profile &&
                    (kind0Profile.displayName || kind0Profile.picture) && (
                      <SSVStack gap="xs" style={styles.kind0Profile}>
                        {isNostrAllowed && kind0Profile.picture && (
                          <SSRemoteImage
                            uri={kind0Profile.picture}
                            style={styles.kind0Picture}
                            resizeMode="cover"
                          />
                        )}
                        {kind0Profile.displayName && (
                          <SSText center size="lg">
                            {kind0Profile.displayName}
                          </SSText>
                        )}
                      </SSVStack>
                    )}
                  <SSText color="muted" center>
                    {t('account.nostrSync.npub')}
                  </SSText>
                  {derivedNpub ? (
                    <SSHStack gap="xs" style={styles.npubRow}>
                      <View
                        style={[
                          styles.deviceColorCircle,
                          { backgroundColor: deviceColor }
                        ]}
                      />
                      <SSTextClipboard text={derivedNpub} fullWidth={false}>
                        <SSText
                          center
                          size="xl"
                          type="mono"
                          style={styles.keyText}
                          selectable
                        >
                          {`${derivedNpub.slice(0, 12)}...${derivedNpub.slice(-4)}`}
                        </SSText>
                      </SSTextClipboard>
                    </SSHStack>
                  ) : (
                    <SSText center color="muted" style={styles.keyText}>
                      {t('account.nostrSync.npubPlaceholder')}
                    </SSText>
                  )}
                  {derivedNpub && (
                    <SSVStack gap="sm">
                      <SSButton
                        variant="default"
                        label={t('common.showQR')}
                        onPress={() =>
                          setQrModal({ type: 'npub', value: derivedNpub })
                        }
                        style={styles.showQrButton}
                      />
                      <SSHStack gap="sm" style={styles.kind0Row}>
                        <SSButton
                          label={t('account.nostrSync.clearKind0')}
                          onPress={clearKind0Profile}
                          disabled={
                            !kind0Profile?.displayName && !kind0Profile?.picture
                          }
                          style={styles.kind0RowButton}
                        />
                        <SSButton
                          variant="secondary"
                          label={t('account.nostrSync.fetchKind0')}
                          onPress={fetchKind0Profile}
                          disabled={loadingFetchKind0}
                          style={styles.kind0RowButton}
                        />
                      </SSHStack>
                    </SSVStack>
                  )}
                  {loadingFetchKind0 && (
                    <SSHStack gap="sm" style={styles.kind0Loading}>
                      <ActivityIndicator size="small" color={Colors.white} />
                      <SSText color="muted">
                        {t('account.nostrSync.fetchKind0Loading')}
                      </SSText>
                    </SSHStack>
                  )}
                </SSVStack>
              </SSVStack>
              <SSVStack gap="xxs">
                <SSText color="muted" center>
                  {t('account.nostrSync.nsec')}
                </SSText>
                {nsecRevealed ? (
                  <SSVStack
                    gap="xs"
                    style={[styles.nsecContainer, styles.nsecContainerExpanded]}
                  >
                    <SSTextInput
                      value={deviceNsec}
                      onChangeText={handleNsecChange}
                      placeholder={t('account.nostrSync.nsec')}
                      style={[styles.input, styles.monoInput]}
                      multiline
                      numberOfLines={2}
                      textAlignVertical="top"
                    />
                    {deviceNsec ? (
                      <SSHStack gap="sm" style={styles.nsecActionRow}>
                        <SSButton
                          variant="default"
                          label={t('common.showQR')}
                          onPress={() =>
                            setQrModal({
                              type: 'nsec',
                              value: deviceNsec.trim()
                            })
                          }
                          style={styles.nsecActionButton}
                        />
                        {deviceMnemonic ? (
                          <SSButton
                            variant="default"
                            label={
                              seedRevealed
                                ? t('account.nostrSync.hideSeed')
                                : t('account.nostrSync.showSeed')
                            }
                            onPress={() => setSeedRevealed((v) => !v)}
                            style={styles.nsecActionButton}
                          />
                        ) : null}
                      </SSHStack>
                    ) : null}
                    {seedRevealed && deviceMnemonic ? (
                      <SSVStack gap="xs" style={styles.seedReveal}>
                        <SSText color="muted" center>
                          {t('account.nostrSync.seedWords')}
                        </SSText>
                        <SSText
                          type="mono"
                          size="sm"
                          selectable
                          center
                          style={styles.seedWordsText}
                        >
                          {deviceMnemonic}
                        </SSText>
                        <SSButton
                          variant="secondary"
                          label={t('account.seed.seedqr.title')}
                          onPress={() => setSeedQrVisible(true)}
                        />
                      </SSVStack>
                    ) : null}
                    <Pressable
                      onPress={() => setNsecRevealed(false)}
                      style={styles.revealRow}
                    >
                      <SSIconEyeOn
                        stroke={Colors.white}
                        height={18}
                        width={18}
                      />
                      <SSText color="muted">
                        {t('account.nostrSync.hideNsec')}
                      </SSText>
                    </Pressable>
                    <SSHStack gap="md" style={styles.clearPasteRow}>
                      <SSButton
                        variant="danger"
                        label={t('common.clear')}
                        onPress={() => {
                          setNsec('')
                          setDeviceMnemonic('')
                          setSeedRevealed(false)
                        }}
                        style={styles.clearPasteButton}
                      />
                      <SSButton
                        variant="secondary"
                        label={t('common.paste')}
                        onPress={pasteNsec}
                        style={styles.clearPasteButton}
                      />
                    </SSHStack>
                  </SSVStack>
                ) : (
                  <Pressable
                    onPress={() => setNsecRevealed(true)}
                    style={[styles.revealRow, styles.nsecContainer]}
                  >
                    <SSText center size="xl" type="mono" style={styles.keyText}>
                      ••••••••••••••••
                    </SSText>
                    <SSIconEyeOff height={18} width={18} />
                  </Pressable>
                )}
              </SSVStack>
            </SSVStack>
            <SSButton
              variant="outline"
              label={t('account.nostrSync.newNsec')}
              onPress={generateNewNsec}
            />
            <SSButton
              variant="secondary"
              label={t('account.nostrSync.save')}
              onPress={saveChanges}
              disabled={!derivedNpub}
            />
            <SSButton
              variant="ghost"
              label={t('common.cancel')}
              onPress={() => router.back()}
              style={styles.cancelButton}
            />
          </SSVStack>
        </SSScrollView>
      </SSVStack>
      <SSModal
        visible={qrModal !== null}
        fullOpacity
        onClose={() => setQrModal(null)}
        label={t('common.cancel')}
      >
        <SSVStack gap="lg" style={styles.qrModalContent}>
          {qrModal && (
            <>
              <SSText center uppercase>
                {qrModal.type === 'npub'
                  ? t('account.nostrSync.npub')
                  : t('account.nostrSync.nsec')}
              </SSText>
              <SSShareableQR
                value={qrModal.value}
                size={220}
                color={Colors.white}
                backgroundColor={Colors.gray[950]}
                ecl="H"
                containerStyle={styles.qrCodeWrapper}
                hideShareButton={qrModal.type !== 'npub'}
              >
                <View style={styles.qrModalDataBox}>
                  <SSText
                    type="mono"
                    size="sm"
                    selectable
                    style={styles.qrModalDataText}
                  >
                    {qrModal.value}
                  </SSText>
                </View>
              </SSShareableQR>
            </>
          )}
        </SSVStack>
      </SSModal>
      {deviceMnemonic ? (
        <SSSeedQR
          mnemonic={deviceMnemonic}
          visible={seedQrVisible}
          title={t('account.nostrSync.seedWords')}
          onClose={() => setSeedQrVisible(false)}
        />
      ) : null}
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  cancelButton: {
    marginTop: 8
  },
  clearPasteButton: {
    flex: 1,
    minWidth: 0
  },
  clearPasteRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    marginTop: 4,
    paddingBottom: 10
  },
  deviceColorCircle: {
    borderRadius: 5,
    height: 10,
    width: 10
  },
  input: {
    height: 'auto',
    minHeight: 80,
    padding: 10
  },
  keyContainerLoading: {
    justifyContent: 'center',
    paddingVertical: 10
  },
  keyText: {
    letterSpacing: 1
  },
  keysContainer: {
    backgroundColor: '#1a1a1a',
    borderColor: Colors.white,
    borderRadius: 8,
    padding: 10,
    paddingBottom: 30,
    paddingHorizontal: 28
  },
  kind0Loading: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingVertical: 8
  },
  kind0Picture: {
    borderRadius: 32,
    height: 64,
    width: 64
  },
  kind0Profile: {
    alignItems: 'center',
    marginTop: 8
  },
  kind0Row: {
    alignSelf: 'stretch'
  },
  kind0RowButton: {
    flex: 1
  },
  mainLayout: {
    paddingBottom: 20,
    paddingTop: 10
  },
  monoInput: {
    fontFamily: Typography.geistMonoRegular
  },
  npubActions: {
    flexWrap: 'wrap',
    justifyContent: 'center'
  },
  npubRow: {
    alignItems: 'center',
    alignSelf: 'center'
  },
  nsecActionButton: {
    flex: 1,
    marginTop: 12,
    minWidth: 0
  },
  nsecActionRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap'
  },
  nsecContainer: {
    backgroundColor: '#1a1a1a',
    borderColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
    paddingHorizontal: 16
  },
  nsecContainerExpanded: {
    paddingTop: 16
  },
  pageContainer: {
    flex: 1
  },
  qrCodeWrapper: {
    backgroundColor: Colors.gray[950],
    borderRadius: 10,
    padding: 16
  },
  qrModalContent: {
    alignItems: 'center',
    paddingHorizontal: 16
  },
  qrModalDataBox: {
    backgroundColor: Colors.gray[900],
    borderRadius: 8,
    maxWidth: '100%',
    padding: 12
  },
  qrModalDataText: {
    textAlign: 'center'
  },
  revealRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24
  },
  scrollView: {
    flex: 1
  },
  seedReveal: {
    marginTop: 8
  },
  seedWordsText: {
    lineHeight: 22
  },
  showQrButton: {
    marginTop: 20
  }
})

export default NostrKeys
