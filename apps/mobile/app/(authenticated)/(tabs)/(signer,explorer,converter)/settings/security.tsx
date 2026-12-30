import { Stack, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconWarning } from '@/components/icons'
import SSAccountPasswordTriesSettings from '@/components/SSAccountPasswordTriesSettings'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSModal from '@/components/SSModal'
import SSPinAuth from '@/components/SSPinAuth'
import SSSeparator from '@/components/SSSeparator'
import SSSlider from '@/components/SSSlider'
import SSText from '@/components/SSText'
import {
  SETTINGS_PIN_MAX_POSSIBLE_TRIES,
  SETTINGS_PIN_MIN_POSSIBLE_TRIES
} from '@/config/auth'
import { useDuressPinStatus } from '@/hooks/useDuressPinStatus'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { useAuthStore } from '@/store/auth'
import { useSettingsStore } from '@/store/settings'
import { clearLastRoute } from '@/utils/lastRouteSession'

const tn = _tn('settings.security')

export default function Security() {
  const router = useRouter()
  const [
    authMode,
    pinMaxTries,
    setPinMaxTries,
    pinTriesPolicy,
    setPinTriesPolicy,
    scramblePinKeyboard,
    setScramblePinKeyboard,
    duressPinEnabled,
    setDuressPinEnabled,
    accountPasswordTriesPolicy,
    setAccountPasswordTriesPolicy,
    accountPasswordMaxTries,
    setAccountPasswordMaxTries
  ] = useAuthStore(
    useShallow((state) => [
      state.authMode,
      state.pinMaxTries,
      state.setPinMaxTries,
      state.pinTriesPolicy,
      state.setPinTriesPolicy,
      state.scramblePinKeyboard,
      state.setScramblePinKeyboard,
      state.duressPinEnabled,
      state.setDuressPinEnabled,
      state.accountPasswordTriesPolicy,
      state.setAccountPasswordTriesPolicy,
      state.accountPasswordMaxTries,
      state.setAccountPasswordMaxTries
    ])
  )
  const [
    skipSeedConfirmation,
    setSkipSeedConfirmation,
    reopenLastScreen,
    setReopenLastScreen,
    flagTaprootExposure,
    setFlagTaprootExposure
  ] = useSettingsStore(
    useShallow((state) => [
      state.skipSeedConfirmation,
      state.setSkipSeedConfirmation,
      state.reopenLastScreen,
      state.setReopenLastScreen,
      state.flagTaprootExposure,
      state.setFlagTaprootExposure
    ])
  )

  const isDuressPinSet = useDuressPinStatus()

  const [localPinMaxTries, setLocalPinMaxTries] = useState(pinMaxTries)
  const [localPinTriesPolicy, setLocalPinTriesPolicy] = useState(pinTriesPolicy)
  const [localScramblePinKeyboard, setLocalScramblePinKeyboard] =
    useState(scramblePinKeyboard)
  const [unlimitedPinModalVisible, setUnlimitedPinModalVisible] =
    useState(false)
  const [localPasswordPolicy, setLocalPasswordPolicy] = useState(
    accountPasswordTriesPolicy
  )
  const [localPasswordMaxTries, setLocalPasswordMaxTries] = useState(
    accountPasswordMaxTries
  )
  const [passwordDeleteModalVisible, setPasswordDeleteModalVisible] =
    useState(false)
  const [passwordDeleteUnderstood, setPasswordDeleteUnderstood] =
    useState(false)
  const [unlimitedPasswordModalVisible, setUnlimitedPasswordModalVisible] =
    useState(false)
  const [localDuressPinEnabled, setLocalDuressPinEnabled] = useState<
    boolean | null
  >(null)
  const [localSkipSeedWordConfirmation, setLocalSkipSeedWordConfirmation] =
    useState(skipSeedConfirmation)
  const [localReopenLastScreen, setLocalReopenLastScreen] =
    useState(reopenLastScreen)
  const [localFlagTaprootExposure, setLocalFlagTaprootExposure] =
    useState(flagTaprootExposure)
  const [duressPinModalVisible, setDuressPinModalVisible] = useState(false)
  const duressPinChecked =
    (localDuressPinEnabled ?? duressPinEnabled) && isDuressPinSet

  function handleOnSave() {
    setPinMaxTries(localPinMaxTries)
    setPinTriesPolicy(localPinTriesPolicy)
    setScramblePinKeyboard(localScramblePinKeyboard)
    if (localPasswordPolicy !== accountPasswordTriesPolicy) {
      setAccountPasswordTriesPolicy(localPasswordPolicy)
    }
    setAccountPasswordMaxTries(localPasswordMaxTries)
    if (localDuressPinEnabled !== null) {
      setDuressPinEnabled(duressPinChecked)
    }
    setSkipSeedConfirmation(localSkipSeedWordConfirmation)
    setReopenLastScreen(localReopenLastScreen)
    setFlagTaprootExposure(localFlagTaprootExposure)
    if (!localReopenLastScreen) {
      void clearLastRoute()
    }
    router.back()
  }

  // Lowering protection needs the PIN; raising it does not.
  function togglePinTriesPolicy() {
    if (localPinTriesPolicy === 'unlimited') {
      setLocalPinTriesPolicy('wipe')
      return
    }
    setUnlimitedPinModalVisible(true)
  }

  function confirmUnlimitedPinTries() {
    setUnlimitedPinModalVisible(false)
    setLocalPinTriesPolicy('unlimited')
  }

  // Turning delete on needs a seed backup; turning it off lowers nothing but
  // still asks for the PIN, so someone holding the phone cannot undo it.
  function toggleAccountPasswordPolicy() {
    if (localPasswordPolicy === 'delete') {
      setUnlimitedPasswordModalVisible(true)
      return
    }
    setPasswordDeleteUnderstood(false)
    setPasswordDeleteModalVisible(true)
  }

  function confirmAccountPasswordDelete() {
    setPasswordDeleteModalVisible(false)
    setLocalPasswordPolicy('delete')
  }

  function confirmUnlimitedAccountPasswords() {
    setUnlimitedPasswordModalVisible(false)
    setLocalPasswordPolicy('unlimited')
  }

  function goSetDuressPin() {
    setDuressPinModalVisible(false)
    // Setting a duress PIN enables it in the store; show that on return.
    setLocalDuressPinEnabled(null)
    router.navigate('/settings/duressPin')
  }

  return (
    <SSMainLayout style={{ paddingTop: 0 }}>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{tn('title')}</SSText>
        }}
      />
      <SSVStack gap="md" justifyBetween>
        <ScrollView showsVerticalScrollIndicator={false}>
          <SSVStack gap="md" style={{ marginTop: 40 }}>
            <SSVStack gap="xs">
              <SSText uppercase>{tn('appPin')}</SSText>
              <SSCheckbox
                label={tn('pinTriesWipe')}
                description={tn('pinTriesWipeDescription')}
                selected={localPinTriesPolicy === 'wipe'}
                onPress={togglePinTriesPolicy}
              />
              {localPinTriesPolicy === 'wipe' && (
                <SSVStack gap="xs">
                  <SSText>{tn('maxPinTries')}</SSText>
                  <SSSlider
                    min={SETTINGS_PIN_MIN_POSSIBLE_TRIES}
                    max={SETTINGS_PIN_MAX_POSSIBLE_TRIES}
                    value={localPinMaxTries}
                    step={1}
                    onValueChange={(value) => setLocalPinMaxTries(value)}
                  />
                </SSVStack>
              )}
              {localPinTriesPolicy === 'unlimited' && (
                <SSText color="muted" size="sm">
                  {tn('pinTriesUnlimitedWarning')}
                </SSText>
              )}
              {authMode === 'pin' && (
                <SSCheckbox
                  label={tn('scramblePinKeyboard')}
                  description={tn('scramblePinKeyboardDescription')}
                  selected={localScramblePinKeyboard}
                  onPress={() =>
                    setLocalScramblePinKeyboard(!localScramblePinKeyboard)
                  }
                />
              )}
              <SSButton
                label={
                  authMode === 'password'
                    ? tn('changePassword')
                    : tn('changePin')
                }
                onPress={() => router.navigate('/settings/changePin')}
              />
            </SSVStack>

            <SSSeparator />

            <SSAccountPasswordTriesSettings
              maxTries={localPasswordMaxTries}
              onMaxTriesChange={setLocalPasswordMaxTries}
              onTogglePolicy={toggleAccountPasswordPolicy}
              policy={localPasswordPolicy}
            />

            <SSSeparator />

            <SSVStack gap="md">
              <SSText uppercase>{tn('lock')}</SSText>
              <SSCheckbox
                label={tn('reopenLastScreen')}
                description={tn('reopenLastScreenDescription')}
                selected={localReopenLastScreen}
                onPress={() => setLocalReopenLastScreen(!localReopenLastScreen)}
              />
            </SSVStack>

            <SSSeparator />

            <SSVStack gap="md">
              <SSText uppercase>{tn('duressPin')}</SSText>
              <SSCheckbox
                label={tn('duressPinEnabled')}
                selected={duressPinChecked}
                disabled={!isDuressPinSet}
                onPress={() => setLocalDuressPinEnabled(!duressPinChecked)}
              />
              <SSButton
                label={tn('duressPinSet')}
                onPress={() => setDuressPinModalVisible(true)}
              />
            </SSVStack>

            <SSSeparator />

            <SSVStack gap="md">
              <SSText uppercase>{tn('seed')}</SSText>
              <SSCheckbox
                label={tn('skipSeedConfirmation')}
                selected={localSkipSeedWordConfirmation}
                onPress={() =>
                  setLocalSkipSeedWordConfirmation(
                    !localSkipSeedWordConfirmation
                  )
                }
              />
            </SSVStack>

            <SSSeparator />

            <SSVStack gap="md">
              <SSText uppercase>{tn('keyExposure')}</SSText>
              <SSCheckbox
                label={tn('flagTaprootExposure')}
                description={tn('flagTaprootExposureDescription')}
                selected={localFlagTaprootExposure}
                onPress={() =>
                  setLocalFlagTaprootExposure(!localFlagTaprootExposure)
                }
              />
            </SSVStack>
          </SSVStack>
        </ScrollView>

        <SSVStack>
          <SSButton
            label={t('common.save')}
            variant="secondary"
            onPress={() => handleOnSave()}
          />
          <SSButton
            label={t('common.cancel')}
            variant="ghost"
            onPress={() => router.back()}
          />
        </SSVStack>
      </SSVStack>

      <SSModal
        visible={unlimitedPinModalVisible}
        fullOpacity
        onClose={() => setUnlimitedPinModalVisible(false)}
      >
        <SSPinAuth
          passwordTitle={tn('pinTriesUnlimitedConfirmPassword')}
          title={tn('pinTriesUnlimitedConfirm')}
          onSuccess={confirmUnlimitedPinTries}
        />
      </SSModal>

      <SSModal
        visible={passwordDeleteModalVisible}
        onClose={() => setPasswordDeleteModalVisible(false)}
        onConfirm={
          passwordDeleteUnderstood ? confirmAccountPasswordDelete : undefined
        }
      >
        <SSVStack gap="lg" style={styles.duressPinModalContainer}>
          <SSHStack>
            <SSIconWarning height={30} width={30} />
            <SSText uppercase weight="bold" size="2xl">
              {t('common.warning')}
            </SSText>
          </SSHStack>
          <SSText size="lg">{tn('accountPasswordDeleteConfirm')}</SSText>
          <SSCheckbox
            label={tn('accountPasswordDeleteUnderstood')}
            selected={passwordDeleteUnderstood}
            onPress={() =>
              setPasswordDeleteUnderstood(!passwordDeleteUnderstood)
            }
          />
        </SSVStack>
      </SSModal>

      <SSModal
        visible={unlimitedPasswordModalVisible}
        fullOpacity
        onClose={() => setUnlimitedPasswordModalVisible(false)}
      >
        <SSPinAuth
          passwordTitle={tn('accountPasswordUnlimitedConfirmPassword')}
          title={tn('accountPasswordUnlimitedConfirm')}
          onSuccess={confirmUnlimitedAccountPasswords}
        />
      </SSModal>

      <SSModal
        visible={duressPinModalVisible}
        onClose={() => setDuressPinModalVisible(false)}
      >
        <SSVStack
          style={styles.duressPinModalContainer}
          itemsCenter
          justifyBetween
        >
          <SSHStack>
            <SSIconWarning height={30} width={30} />
            <SSText uppercase weight="bold" size="4xl">
              {t('common.warning')}
            </SSText>
            <SSIconWarning height={30} width={30} />
          </SSHStack>
          <SSVStack>
            <SSText size="lg">{tn('duressPinText1')}</SSText>
            <SSText size="lg" weight="bold">
              {tn('duressPinText2')}
            </SSText>
            <SSText size="lg" weight="bold">
              {tn('duressPinText3')}
            </SSText>
            <SSText size="lg" weight="bold">
              {tn('duressPinText4')}
            </SSText>
          </SSVStack>
          <SSButton
            label={tn('duressPin')}
            onPress={goSetDuressPin}
            variant="secondary"
            style={styles.duressPinModalBtn}
          />
        </SSVStack>
      </SSModal>
    </SSMainLayout>
  )
}

const styles = StyleSheet.create({
  duressPinModalBtn: {
    width: '100%'
  },
  duressPinModalContainer: {
    flex: 1,
    flexGrow: 1,
    height: '100%',
    width: '100%'
  }
})
