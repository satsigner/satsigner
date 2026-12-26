import { useEffect, useState } from 'react'
import { View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconAdd, SSIconGreen, SSIconGreenNoSecret } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSMnemonicWordCountSelectModal from '@/components/SSMnemonicWordCountSelectModal'
import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import SSTextInput from '@/components/SSTextInput'
import { useKeySourceLabel } from '@/hooks/useKeySourceLabel'
import { useMultisigKeyValidation } from '@/hooks/useKeyValidation'
import SSFormLayout from '@/layouts/SSFormLayout'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountBuilderStore } from '@/store/accountBuilder'
import { useAccountsStore } from '@/store/accounts'
import { useBlockchainStore } from '@/store/blockchain'
import { Colors } from '@/styles'
import type { Key } from '@/types/models/Account'
import { getExtendedKeyFromDescriptor } from '@/utils/bip32'
import { hasEncryptedSecret, secretHoldsSeed } from '@/utils/key'

import SSPressable from './SSPressable'

type SSMultisigKeyControlProps = {
  index: number
  keyCount: number
  keyDetails?: Key
  isSettingsMode?: boolean
  accountId?: string
  /** Open the mnemonic import flow for this key. */
  onImportMnemonic: () => void
  /** Open the generate-mnemonic key settings flow for this key. */
  onGenerateMnemonic: () => void
  /** Open the descriptor import flow for this key. */
  onImportDescriptor: () => void
  /** Open the extended-public-key import flow for this key. */
  onImportExtendedPub: () => void
  /** Open the export public key (xpub) screen for this key. */
  onShareXpub: () => void
  /** Open the export descriptor screen for this key. */
  onShareDescriptor: () => void
  /** Open the export seed words screen for this key. */
  onViewSeedWords: () => void
}

function getKeyExtendedPublicKey(keyDetails: Key | undefined) {
  if (!keyDetails || typeof keyDetails.secret !== 'object') {
    return ''
  }

  const { secret } = keyDetails

  if (secret.extendedPublicKey) {
    return secret.extendedPublicKey
  }

  if (secret.externalDescriptor) {
    return getExtendedKeyFromDescriptor(secret.externalDescriptor)
  }

  return ''
}

function isKeySeedDropped(keyDetails: Key | undefined) {
  return (
    typeof keyDetails?.secret === 'object' &&
    !secretHoldsSeed(keyDetails.secret)
  )
}

function SSMultisigKeyControl({
  index,
  keyCount,
  keyDetails,
  isSettingsMode = false,
  accountId,
  onImportMnemonic,
  onGenerateMnemonic,
  onImportDescriptor,
  onImportExtendedPub,
  onShareXpub,
  onShareDescriptor,
  onViewSeedWords
}: SSMultisigKeyControlProps) {
  const [
    setKeyName,
    setCreationType,
    setNetwork,
    resetKey,
    dropSeedFromKey,
    setMnemonicWordCount,
    globalScriptVersion
  ] = useAccountBuilderStore(
    useShallow((state) => [
      state.setKeyName,
      state.setCreationType,
      state.setNetwork,
      state.resetKey,
      state.dropSeedFromKey,
      state.setMnemonicWordCount,
      state.scriptVersion
    ])
  )
  const [updateKeyName, dropSeedFromKeyExisting] = useAccountsStore(
    useShallow((state) => [state.updateKeyName, state.dropSeedFromKey])
  )
  const network = useBlockchainStore((state) => state.selectedNetwork)

  // Use account's script version in settings mode, global script version in creation mode
  const scriptVersion =
    isSettingsMode && keyDetails?.scriptVersion
      ? keyDetails.scriptVersion
      : globalScriptVersion

  const [isExpanded, setIsExpanded] = useState(false)
  const [localKeyName, setLocalKeyName] = useState(keyDetails?.name || '')
  const [extractedPublicKey, setExtractedPublicKey] = useState(() =>
    getKeyExtendedPublicKey(keyDetails)
  )
  const [seedDropped, setSeedDropped] = useState(() =>
    isKeySeedDropped(keyDetails)
  )
  const [dropSeedModalVisible, setDropSeedModalVisible] = useState(false)
  const [resetKeyModalVisible, setResetKeyModalVisible] = useState(false)
  const [wordCountModalVisible, setWordCountModalVisible] = useState(false)
  const [localMnemonicWordCount, setLocalMnemonicWordCount] =
    useState<NonNullable<Key['mnemonicWordCount']>>(24)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)

  const [syncedKeyDetails, setSyncedKeyDetails] = useState(keyDetails)
  const keyDetailsChanged = keyDetails !== syncedKeyDetails
  const keyNameChanged = keyDetails?.name !== syncedKeyDetails?.name
  if (keyDetailsChanged) {
    setSyncedKeyDetails(keyDetails)
    setExtractedPublicKey(getKeyExtendedPublicKey(keyDetails))
  }
  if (keyDetailsChanged && typeof keyDetails?.secret === 'object') {
    setSeedDropped(!secretHoldsSeed(keyDetails.secret))
  }
  if (keyNameChanged && keyDetails?.name !== undefined) {
    setLocalKeyName(keyDetails.name)
    setHasUnsavedChanges(false)
  }

  const animatedHeight = useSharedValue(0)
  const animatedOpacity = useSharedValue(0)
  const [contentHeight, setContentHeight] = useState(0)

  useEffect(() => {
    if (isExpanded) {
      const targetHeight = contentHeight > 0 ? contentHeight : 300
      animatedHeight.set(withTiming(targetHeight + 50 - 16, { duration: 100 }))
      animatedOpacity.set(withTiming(1, { duration: 100 }))
    } else {
      animatedHeight.set(withTiming(0, { duration: 100 }))
      animatedOpacity.set(withTiming(0, { duration: 100 }))
    }
  }, [isExpanded, contentHeight, animatedHeight, animatedOpacity])

  const expandStyle = useAnimatedStyle(() => ({
    height: animatedHeight.value,
    opacity: animatedOpacity.value,
    overflow: 'hidden' as const
  }))

  const { sourceLabel, importExtendedLabel, dropSeedLabel, shareXpubLabel } =
    useKeySourceLabel({
      keyDetails,
      network,
      scriptVersion,
      seedDropped
    })

  const { isKeyCompleted, hasSeed, hasNoSecret } = useMultisigKeyValidation({
    keyDetails,
    seedDropped
  })

  function handleWordCountSelection() {
    setWordCountModalVisible(false)
    setMnemonicWordCount(localMnemonicWordCount)
    onImportMnemonic()
  }

  function handleAction(type: NonNullable<Key['creationType']>) {
    if (!localKeyName.trim()) {
      return
    }

    useAccountBuilderStore.getState().clearKeyState()
    setCreationType(type)
    setKeyName(localKeyName)
    setNetwork(network)

    if (type === 'generateMnemonic') {
      onGenerateMnemonic()
    } else if (type === 'importMnemonic') {
      setWordCountModalVisible(true)
    } else if (type === 'importDescriptor') {
      onImportDescriptor()
    } else if (type === 'importExtendedPub') {
      onImportExtendedPub()
    }
  }

  function handleCompletedKeyAction(
    action: 'dropSeed' | 'shareXpub' | 'shareDescriptor' | 'resetKey'
  ) {
    switch (action) {
      case 'dropSeed': {
        setDropSeedModalVisible(true)
        break
      }
      case 'shareXpub': {
        onShareXpub()
        break
      }
      case 'shareDescriptor': {
        onShareDescriptor()
        break
      }
      case 'resetKey': {
        setResetKeyModalVisible(true)
        break
      }
      default: {
        break
      }
    }
  }

  async function handleDropSeed() {
    if (!keyDetails) {
      return
    }

    const result =
      isSettingsMode && accountId
        ? await dropSeedFromKeyExisting(accountId, index)
        : dropSeedFromKey(index)

    if (!result.success) {
      toast.error(t('account.seed.dropSeedError'))
      return
    }
    setSeedDropped(true)
  }

  async function resetExistingKey(existingAccountId: string) {
    const result = await dropSeedFromKeyExisting(existingAccountId, index)
    if (!result.success) {
      toast.error(t('account.seed.resetKeyError'))
      return
    }
    setSeedDropped(true)
    toast.success(t('account.seed.resetKeySuccess'))
  }

  function handleResetKey() {
    if (!keyDetails) {
      return
    }
    if (isSettingsMode && accountId) {
      void resetExistingKey(accountId)
      return
    }

    resetKey(index)
    setLocalKeyName('')
    setExtractedPublicKey('')
    setSeedDropped(false)
    toast.success(t('account.seed.resetKeySuccess'))
  }

  function handleKeyNameChange(newName: string) {
    setLocalKeyName(newName)
    setHasUnsavedChanges(true)
  }

  function handleSaveKeyName() {
    if (isSettingsMode && accountId && localKeyName.trim()) {
      updateKeyName(accountId, index, localKeyName.trim())
      setHasUnsavedChanges(false)
      toast.success(t('account.key.nameSaved'))
    }
  }

  if (hasEncryptedSecret(keyDetails) && !isSettingsMode) {
    return null
  }

  const fingerprint =
    (typeof keyDetails?.secret === 'object' && keyDetails.secret.fingerprint) ||
    keyDetails?.fingerprint ||
    ''

  const extendedPublicKey =
    extractedPublicKey ||
    (typeof keyDetails?.secret === 'object' &&
      keyDetails.secret.extendedPublicKey) ||
    ''

  const formattedPubKey =
    extendedPublicKey && extendedPublicKey.length > 12
      ? `${extendedPublicKey.slice(0, 7)}...${extendedPublicKey.slice(-4)}`
      : extendedPublicKey

  function renderCompletedKeyActions() {
    return (
      <>
        {hasSeed ? (
          <SSButton
            label={t('account.seed.viewSeedWords')}
            onPress={onViewSeedWords}
            variant="secondary"
          />
        ) : null}
        <SSButton
          label={shareXpubLabel}
          onPress={() => handleCompletedKeyAction('shareXpub')}
        />
        <SSButton
          label={t('account.seed.shareDescriptor')}
          onPress={() => handleCompletedKeyAction('shareDescriptor')}
        />
        {hasSeed ? (
          <SSButton
            label={dropSeedLabel}
            onPress={() => handleCompletedKeyAction('dropSeed')}
            variant="outline"
          />
        ) : null}
        {hasSeed || !isSettingsMode ? (
          <SSButton
            label={t('account.seed.resetKey')}
            onPress={() => handleCompletedKeyAction('resetKey')}
            variant="danger"
          />
        ) : null}
      </>
    )
  }

  function renderIncompleteKeyActions() {
    return (
      <>
        <SSButton
          label={t('account.generate.newSecretSeed')}
          disabled={!localKeyName.trim()}
          onPress={() => handleAction('generateMnemonic')}
        />
        <SSButton
          label={t('account.import.title2')}
          disabled={!localKeyName.trim()}
          onPress={() => handleAction('importMnemonic')}
        />
        <SSButton
          label={t('account.import.descriptor')}
          disabled={!localKeyName.trim()}
          onPress={() => handleAction('importDescriptor')}
        />
        <SSButton
          label={importExtendedLabel}
          disabled={!localKeyName.trim()}
          onPress={() => handleAction('importExtendedPub')}
        />
      </>
    )
  }

  function renderKeyActions() {
    if (isKeyCompleted) {
      return renderCompletedKeyActions()
    }
    if (isSettingsMode) {
      return (
        <SSText center color="muted">
          {t('account.seed.emptyKeyExistingAccount')}
        </SSText>
      )
    }
    return renderIncompleteKeyActions()
  }

  return (
    <View
      style={[
        {
          borderColor: '#444444',
          borderTopWidth: 1,
          paddingBottom: 16,
          paddingTop: 16
        },
        index === keyCount - 1 && { borderBottomWidth: 1 }
      ]}
    >
      <SSPressable
        onPress={() => {
          setIsExpanded(!isExpanded)
        }}
        style={{
          paddingBottom: 8,
          paddingTop: 8,
          width: '100%'
        }}
      >
        <SSHStack justifyBetween style={{ width: '100%' }}>
          <SSHStack
            gap="sm"
            style={{ alignItems: 'center', flex: 1, minWidth: 0 }}
          >
            {keyDetails?.creationType ? (
              hasNoSecret ? (
                <SSIconGreenNoSecret width={24} height={24} />
              ) : (
                <SSIconGreen width={24} height={24} />
              )
            ) : (
              <SSIconAdd width={24} height={24} />
            )}
            <SSText color="muted" size="lg" style={{ paddingHorizontal: 10 }}>
              {t('common.key')} {index + 1}
            </SSText>
            <SSVStack gap="none" style={{ flex: 1, minWidth: 0 }}>
              <SSText color="muted" ellipsizeMode="tail" numberOfLines={1}>
                {sourceLabel}
              </SSText>
              <SSText
                color={keyDetails?.name ? 'white' : 'muted'}
                ellipsizeMode="tail"
                numberOfLines={1}
              >
                {keyDetails?.name ?? t('account.seed.noLabel')}
              </SSText>
            </SSVStack>
          </SSHStack>
          <SSVStack
            gap="none"
            style={{
              alignItems: 'flex-end',
              flexGrow: 0,
              flexShrink: 1,
              marginLeft: 8,
              maxWidth: '52%',
              minWidth: 0
            }}
          >
            <SSText
              type="mono"
              color={fingerprint ? 'white' : 'muted'}
              ellipsizeMode="tail"
              numberOfLines={1}
              style={{ textAlign: 'right', width: '100%' }}
            >
              {fingerprint || t('account.fingerprint')}
            </SSText>
            <SSText
              type="mono"
              color={extendedPublicKey ? 'white' : 'muted'}
              selectable
              numberOfLines={1}
              ellipsizeMode="middle"
              style={{ textAlign: 'right', width: '100%' }}
            >
              {formattedPubKey || t('account.seed.publicKey')}
            </SSText>
          </SSVStack>
        </SSHStack>
      </SSPressable>

      <Animated.View style={expandStyle}>
        {/* Hidden content for measurement - always rendered but invisible */}
        <View
          style={{
            left: 0,
            opacity: 0,
            position: 'absolute',
            right: 0,
            top: -10_000 // Move off-screen
          }}
          onLayout={(event) => {
            const { height } = event.nativeEvent.layout
            setContentHeight(height)
          }}
        >
          <SSVStack style={{ paddingBottom: 24, paddingTop: 16 }} gap="lg">
            {(!isKeyCompleted || isSettingsMode) && (
              <SSFormLayout>
                <SSFormLayout.Item>
                  <SSFormLayout.Label
                    label={t('account.participant.keyName')}
                  />
                  <SSTextInput
                    value={localKeyName}
                    onChangeText={handleKeyNameChange}
                  />
                  {isSettingsMode && hasUnsavedChanges && (
                    <SSButton
                      label={t('common.save')}
                      variant="secondary"
                      onPress={handleSaveKeyName}
                      style={{ marginTop: 8 }}
                    />
                  )}
                </SSFormLayout.Item>
              </SSFormLayout>
            )}
            <SSVStack gap="sm">{renderKeyActions()}</SSVStack>
          </SSVStack>
        </View>
        {/* Visible content - same as hidden measurement content */}
        <SSVStack style={{ paddingBottom: 24, paddingTop: 16 }} gap="lg">
          {(!isKeyCompleted || isSettingsMode) && (
            <SSFormLayout>
              <SSFormLayout.Item>
                <SSFormLayout.Label label={t('account.participant.keyName')} />
                <SSTextInput
                  value={localKeyName}
                  onChangeText={handleKeyNameChange}
                />
                {isSettingsMode && hasUnsavedChanges && (
                  <SSButton
                    label={t('common.save')}
                    variant="secondary"
                    onPress={handleSaveKeyName}
                    style={{ marginTop: 8 }}
                  />
                )}
              </SSFormLayout.Item>
            </SSFormLayout>
          )}

          <SSVStack gap="sm">{renderKeyActions()}</SSVStack>
        </SSVStack>
      </Animated.View>

      {/* Drop Seed Confirmation Modal */}
      <SSModal
        visible={dropSeedModalVisible}
        onClose={() => setDropSeedModalVisible(false)}
        label=""
      >
        <SSVStack
          itemsCenter
          gap="lg"
          style={{
            backgroundColor: Colors.white,
            borderRadius: 8,
            boxShadow: '0 2px 3.84px rgba(0, 0, 0, 0.25)',
            marginHorizontal: 40,
            maxWidth: 300,
            paddingHorizontal: 16,
            paddingVertical: 20
          }}
        >
          {/* Title */}
          <SSText
            size="lg"
            weight="bold"
            center
            style={{ color: Colors.black, marginBottom: 4 }}
          >
            {t('account.seed.dropSeedConfirm.title')}
          </SSText>

          {/* Message */}
          <SSText
            color="muted"
            center
            size="md"
            style={{
              lineHeight: 20,
              marginBottom: 8,
              maxWidth: 260
            }}
          >
            {t('account.seed.dropSeedConfirm.message')}
          </SSText>

          {/* Action Buttons */}
          <SSHStack gap="sm" style={{ width: '100%' }}>
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => setDropSeedModalVisible(false)}
              style={{
                backgroundColor: Colors.gray[100],
                borderWidth: 0,
                flex: 1
              }}
              textStyle={{ color: Colors.black }}
            />
            <SSButton
              label={t('account.seed.dropSeedConfirm.confirm')}
              variant="danger"
              onPress={() => {
                setDropSeedModalVisible(false)
                handleDropSeed()
              }}
              style={{ flex: 1 }}
            />
          </SSHStack>
        </SSVStack>
      </SSModal>
      <SSModal
        visible={resetKeyModalVisible}
        onClose={() => setResetKeyModalVisible(false)}
        label=""
      >
        <SSVStack
          itemsCenter
          gap="lg"
          style={{
            backgroundColor: Colors.white,
            borderRadius: 8,
            boxShadow: '0 2px 3.84px rgba(0, 0, 0, 0.25)',
            marginHorizontal: 40,
            maxWidth: 300,
            paddingHorizontal: 16,
            paddingVertical: 20
          }}
        >
          {/* Title */}
          <SSText
            size="lg"
            weight="bold"
            center
            style={{ color: Colors.black, marginBottom: 4 }}
          >
            {t('account.seed.resetKeyConfirm.title')}
          </SSText>

          {/* Message */}
          <SSText
            color="muted"
            center
            size="md"
            style={{
              lineHeight: 20,
              marginBottom: 8,
              maxWidth: 260
            }}
          >
            {isSettingsMode
              ? t('account.seed.resetKeyConfirm.messageExisting')
              : t('account.seed.resetKeyConfirm.message')}
          </SSText>
          <SSHStack gap="sm" style={{ width: '100%' }}>
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => setResetKeyModalVisible(false)}
              style={{
                backgroundColor: Colors.gray[100],
                borderWidth: 0,
                flex: 1
              }}
              textStyle={{ color: Colors.black }}
            />
            <SSButton
              label={t('account.seed.resetKeyConfirm.confirm')}
              variant="danger"
              onPress={() => {
                setResetKeyModalVisible(false)
                handleResetKey()
              }}
              style={{ flex: 1 }}
            />
          </SSHStack>
        </SSVStack>
      </SSModal>
      <SSMnemonicWordCountSelectModal
        visible={wordCountModalVisible}
        selectedWordCount={localMnemonicWordCount}
        onChange={setLocalMnemonicWordCount}
        onSelect={handleWordCountSelection}
        onCancel={() => setWordCountModalVisible(false)}
      />
    </View>
  )
}

export default SSMultisigKeyControl
