import { Stack, useRouter } from 'expo-router'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  SSIconAbout,
  SSIconDev,
  SSIconFeature,
  SSIconFiat,
  SSIconLock,
  SSIconNetwork,
  SSIconTriangle
} from '@/components/icons'
import SSSettingsCards from '@/components/SSSettingsCard'
import SSText from '@/components/SSText'
import { useFiatData } from '@/hooks/useFiatData'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { isDeveloperModeAvailable } from '@/utils/developerMode'

const SETTINGS_ICON_STROKE_WIDTH = 1.2

export default function Settings() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { showCurrentFiat } = useFiatData()
  const developerModeEnabled = useSettingsStore(
    (state) => state.developerModeEnabled
  )
  const showDeveloper = isDeveloperModeAvailable(developerModeEnabled)

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => <SSText uppercase>{t('settings.title')}</SSText>
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
        <SSVStack gap="none">
          <SSSettingsCards
            title={t('settings.network.title')}
            description={t('settings.network.description')}
            icon={
              <SSIconNetwork
                height={24}
                width={24}
                screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
              />
            }
            onPress={() => router.navigate('/settings/network')}
          />
          <SSSettingsCards
            title={t('settings.ark.title')}
            description={t('settings.ark.description')}
            icon={
              <SSIconTriangle
                height={24}
                width={24}
                screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
              />
            }
            onPress={() => router.navigate('/settings/ark')}
          />
          <SSSettingsCards
            title={t('settings.features.title')}
            description={t('settings.features.description')}
            icon={
              <SSIconFeature
                height={24}
                width={24}
                screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
              />
            }
            onPress={() => router.navigate('/settings/features')}
          />
          {showCurrentFiat ? (
            <SSSettingsCards
              title={t('settings.fiat.title')}
              description={t('settings.fiat.description')}
              icon={
                <SSIconFiat
                  height={16}
                  width={24}
                  screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
                />
              }
              onPress={() => router.navigate('/settings/fiat')}
            />
          ) : null}
          <SSSettingsCards
            title={t('settings.security.title')}
            description={t('settings.security.description')}
            icon={
              <SSIconLock
                height={32}
                width={24}
                screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
              />
            }
            onPress={() => router.navigate('/settings/security')}
          />
          <SSSettingsCards
            title={t('settings.about.title')}
            description={t('settings.about.description')}
            icon={
              <SSIconAbout
                height={26}
                width={26}
                screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
              />
            }
            onPress={() => router.navigate('/settings/about')}
          />
          {showDeveloper ? (
            <SSSettingsCards
              title={t('settings.developer.title')}
              description={t('settings.developer.description')}
              icon={
                <SSIconDev
                  height={24}
                  width={24}
                  screenStrokeWidth={SETTINGS_ICON_STROKE_WIDTH}
                />
              }
              onPress={() => router.navigate('/settings/developer')}
            />
          ) : null}
        </SSVStack>
      </ScrollView>
    </>
  )
}
