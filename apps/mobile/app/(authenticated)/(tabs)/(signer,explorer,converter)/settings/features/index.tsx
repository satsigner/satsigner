import { Stack, useRouter } from 'expo-router'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  SSIconBubbles,
  SSIconFiat,
  SSIconHistoryChart,
  SSIconLock,
  SSIconSeed,
  SSIconZero
} from '@/components/icons'
import SSSettingsCards from '@/components/SSSettingsCard'
import SSText from '@/components/SSText'
import { FIAT_DATA_SETTINGS_ROUTE } from '@/constants/routes'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors } from '@/styles'

export default function Features() {
  const router = useRouter()
  const insets = useSafeAreaInsets()

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>{t('settings.features.title')}</SSText>
          )
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
        <SSVStack gap="none">
              <SSSettingsCards
                title={t('settings.features.charts.title')}
                description={t('settings.features.charts.description')}
                icon={
                  <SSIconHistoryChart
                    width={24}
                    height={24}
                    stroke={Colors.white}
                  />
                }
                onPress={() => {
                  router.navigate('/settings/features/charts')
                }}
              />
              <SSSettingsCards
                title={t('settings.features.currencyFormatting.title')}
                description={t(
                  'settings.features.currencyFormatting.description'
                )}
                icon={<SSIconZero width={24} height={24} />}
                onPress={() => {
                  router.navigate('/settings/features/currencyFormatting')
                }}
              />
              <SSSettingsCards
                title={t('settings.features.fiatData.title')}
                description={t('settings.features.fiatData.description')}
                icon={<SSIconFiat width={24} height={16} />}
                onPress={() => {
                  router.navigate(FIAT_DATA_SETTINGS_ROUTE)
                }}
              />
              <SSSettingsCards
                title={t('settings.features.autoSelectUtxos.title')}
                description={t('settings.features.autoSelectUtxos.description')}
                icon={<SSIconBubbles width={24} height={24} />}
                onPress={() => {
                  router.navigate('/settings/features/autoSelectUtxos')
                }}
              />
              <SSSettingsCards
                title={t('settings.features.bip39.title')}
                description={t('settings.features.bip39.description')}
                icon={<SSIconSeed width={24} height={24} />}
                onPress={() => {
                  router.navigate('/settings/features/bip39')
                }}
              />
              <SSSettingsCards
                title={t('settings.payjoin.title')}
                description={t('settings.payjoin.description')}
                icon={<SSIconBubbles width={24} height={24} />}
                onPress={() => {
                  router.navigate('/settings/features/payjoin')
                }}
              />
              <SSSettingsCards
                title={t('settings.branta.title')}
                description={t('settings.branta.description')}
                icon={<SSIconLock width={24} height={32} />}
                onPress={() => {
                  router.navigate('/settings/features/branta')
                }}
              />
        </SSVStack>
      </ScrollView>
    </>
  )
}
