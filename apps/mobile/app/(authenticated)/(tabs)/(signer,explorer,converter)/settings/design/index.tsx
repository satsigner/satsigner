import { Stack, useRouter } from 'expo-router'

import {
  SSIconComponents,
  SSIconDashboards,
  SSIconFeatures,
  SSIconShapes,
  SSIconTypography
} from '@/components/icons'
import SSDevOnlyRoute from '@/components/SSDevOnlyRoute'
import SSSettingsCard from '@/components/SSSettingsCard'
import SSText from '@/components/SSText'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'

const CARD_ICON_SIZE = 24

function DesignIndexScreen() {
  const router = useRouter()

  function handleOpenTypography() {
    router.navigate('/settings/design/typography')
  }

  function handleOpenIcons() {
    router.navigate('/settings/design/icons')
  }

  function handleOpenComponents() {
    router.navigate('/settings/design/components')
  }

  function handleOpenFeatures() {
    router.navigate('/settings/design/features')
  }

  function handleOpenDashboards() {
    router.navigate('/settings/design/dashboards')
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>{t('settings.developer.design')}</SSText>
          )
        }}
      />
      <SSMainLayout fullWidth>
        <SSScrollView showsVerticalScrollIndicator={false}>
          <SSVStack gap="none">
            <SSSettingsCard
              title={t('settings.developer.designSystem.typography.title')}
              description={t(
                'settings.developer.designSystem.typography.description'
              )}
              icon={
                <SSIconTypography
                  width={CARD_ICON_SIZE}
                  height={CARD_ICON_SIZE}
                />
              }
              onPress={handleOpenTypography}
            />
            <SSSettingsCard
              title={t('settings.developer.icons')}
              description={t(
                'settings.developer.designSystem.icons.description'
              )}
              icon={
                <SSIconShapes width={CARD_ICON_SIZE} height={CARD_ICON_SIZE} />
              }
              onPress={handleOpenIcons}
            />
            <SSSettingsCard
              title={t('settings.developer.designSystem.components.title')}
              description={t(
                'settings.developer.designSystem.components.description'
              )}
              icon={
                <SSIconComponents
                  width={CARD_ICON_SIZE}
                  height={CARD_ICON_SIZE}
                />
              }
              onPress={handleOpenComponents}
            />
            <SSSettingsCard
              title={t('settings.developer.designSystem.features.title')}
              description={t(
                'settings.developer.designSystem.features.description'
              )}
              icon={
                <SSIconFeatures
                  width={CARD_ICON_SIZE}
                  height={CARD_ICON_SIZE}
                />
              }
              onPress={handleOpenFeatures}
            />
            <SSSettingsCard
              title={t('settings.developer.designSystem.dashboards.title')}
              description={t(
                'settings.developer.designSystem.dashboards.description'
              )}
              icon={
                <SSIconDashboards
                  width={CARD_ICON_SIZE}
                  height={CARD_ICON_SIZE}
                />
              }
              onPress={handleOpenDashboards}
            />
          </SSVStack>
        </SSScrollView>
      </SSMainLayout>
    </>
  )
}

export default function DesignIndex() {
  return (
    <SSDevOnlyRoute>
      <DesignIndexScreen />
    </SSDevOnlyRoute>
  )
}
