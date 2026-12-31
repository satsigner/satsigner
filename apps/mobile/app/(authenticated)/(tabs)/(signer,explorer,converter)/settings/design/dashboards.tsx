import { Stack } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useShallow } from 'zustand/react/shallow'

import SSConverterDashboard from '@/components/dashboard/SSConverterDashboard'
import SSExplorerDashboard from '@/components/dashboard/SSExplorerDashboard'
import SSSignerDashboard from '@/components/dashboard/SSSignerDashboard'
import { SSIconArrowsClockwise } from '@/components/icons'
import SSDevOnlyRoute from '@/components/SSDevOnlyRoute'
import SSIconButton from '@/components/SSIconButton'
import SSOutlineGlassBorders from '@/components/SSOutlineGlassBorders'
import SSText from '@/components/SSText'
import {
  HEADER_CHROME_HIT_BOX,
  HEADER_CHROME_SETTINGS_ICON_SIZE,
  HEADER_ICON_STROKE
} from '@/constants/headerChrome'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { DashboardSection } from '@/types/ui/dashboard'
import {
  CONVERTER_DESIGN_SCENARIOS,
  EXPLORER_DESIGN_SCENARIOS,
  getNextScenarioIndex,
  SIGNER_DESIGN_SCENARIOS
} from '@/utils/dashboardFixtures'

const REFRESH_INLINE_ICON_SIZE = 14

const SECTION_TABS: DashboardSection[] = ['signer', 'explorer', 'converter']

function getSectionLabel(section: DashboardSection): string {
  if (section === 'explorer') {
    return t('navigation.label.explorer')
  }
  if (section === 'converter') {
    return t('navigation.label.converter')
  }
  return t('navigation.label.signer')
}

function DesignDashboardsScreen() {
  const [currencyUnit, useZeroPadding] = useSettingsStore(
    useShallow((state) => [state.currencyUnit, state.useZeroPadding])
  )
  const [section, setSection] = useState<DashboardSection>('signer')
  const [scenarioIndices, setScenarioIndices] = useState<
    Record<DashboardSection, number>
  >({
    converter: 1,
    explorer: 1,
    signer: 4
  })
  const [refreshTick, setRefreshTick] = useState(0)

  const totalForSection =
    section === 'signer'
      ? SIGNER_DESIGN_SCENARIOS.length
      : section === 'explorer'
        ? EXPLORER_DESIGN_SCENARIOS.length
        : CONVERTER_DESIGN_SCENARIOS.length

  function handleRefresh() {
    setScenarioIndices((prev) => ({
      ...prev,
      [section]: getNextScenarioIndex(prev[section], totalForSection)
    }))
    setRefreshTick((prev) => prev + 1)
  }

  const signerScenario = SIGNER_DESIGN_SCENARIOS[scenarioIndices.signer]
  const explorerScenario = EXPLORER_DESIGN_SCENARIOS[scenarioIndices.explorer]
  const converterScenario =
    CONVERTER_DESIGN_SCENARIOS[scenarioIndices.converter]

  const activeScenario =
    section === 'signer'
      ? signerScenario
      : section === 'explorer'
        ? explorerScenario
        : converterScenario

  const currentIndex = scenarioIndices[section] + 1
  const layoutKey = `${section}-${activeScenario.id}-${refreshTick}`

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <SSIconButton
              accessibilityLabel={t('dashboard.design.refresh')}
              style={HEADER_CHROME_HIT_BOX}
              onPress={handleRefresh}
            >
              <SSIconArrowsClockwise
                height={HEADER_CHROME_SETTINGS_ICON_SIZE}
                stroke={HEADER_ICON_STROKE}
                width={HEADER_CHROME_SETTINGS_ICON_SIZE}
              />
            </SSIconButton>
          ),
          headerTitle: () => (
            <SSText uppercase>
              {t('settings.developer.designSystem.dashboards.title')}
            </SSText>
          )
        }}
      />
      <SSMainLayout fullWidth>
        <SSScrollView showsVerticalScrollIndicator={false}>
          <SSVStack gap="md" style={styles.content}>
            <View style={styles.tabBar}>
              {SECTION_TABS.map((item) => {
                const selected = item === section
                return (
                  <Pressable
                    key={item}
                    onPress={() => setSection(item)}
                    style={[styles.tabItem, selected && styles.tabItemSelected]}
                  >
                    {selected && <SSOutlineGlassBorders />}
                    <SSText
                      uppercase
                      size="xs"
                      color={selected ? 'white' : 'muted'}
                      style={styles.tabLabel}
                    >
                      {getSectionLabel(item)}
                    </SSText>
                  </Pressable>
                )
              })}
            </View>

            <View style={styles.scenarioBar}>
              <SSOutlineGlassBorders />
              <SSHStack justifyBetween style={styles.scenarioRow}>
                <SSVStack gap="none" style={styles.scenarioText}>
                  <SSHStack gap="xs" style={styles.scenarioTitleRow}>
                    <SSText uppercase size="xs">
                      {activeScenario.label}
                    </SSText>
                    <SSText size="xxs" color="muted">
                      {currentIndex}/{totalForSection}
                    </SSText>
                  </SSHStack>
                  <SSText size="xs" color="muted" numberOfLines={1}>
                    {activeScenario.subtitle}
                  </SSText>
                </SSVStack>

                <Pressable
                  onPress={handleRefresh}
                  style={({ pressed }) => [
                    styles.refreshButton,
                    pressed && styles.refreshPressed
                  ]}
                >
                  <SSIconArrowsClockwise
                    height={REFRESH_INLINE_ICON_SIZE}
                    stroke={Colors.gray[100]}
                    width={REFRESH_INLINE_ICON_SIZE}
                  />
                  <SSText uppercase size="xxs">
                    {t('dashboard.design.refresh')}
                  </SSText>
                </Pressable>
              </SSHStack>
            </View>

            {section === 'signer' && (
              <SSSignerDashboard
                data={{ ...signerScenario.data, currencyUnit, useZeroPadding }}
                layoutKey={layoutKey}
              />
            )}
            {section === 'explorer' && (
              <SSExplorerDashboard
                data={explorerScenario.data}
                layoutKey={layoutKey}
              />
            )}
            {section === 'converter' && (
              <SSConverterDashboard
                data={converterScenario.data}
                layoutKey={layoutKey}
              />
            )}
          </SSVStack>
        </SSScrollView>
      </SSMainLayout>
    </>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 40
  },
  refreshButton: {
    alignItems: 'center',
    backgroundColor: Colors.gray[880],
    borderColor: Colors.gray[700],
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  refreshPressed: {
    opacity: 0.7
  },
  scenarioBar: {
    backgroundColor: Colors.gray[925],
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 10,
    position: 'relative'
  },
  scenarioRow: {
    alignItems: 'center',
    gap: 10
  },
  scenarioText: {
    flex: 1
  },
  scenarioTitleRow: {
    alignItems: 'center'
  },
  tabBar: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[850],
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 4
  },
  tabItem: {
    alignItems: 'center',
    borderRadius: 4,
    flex: 1,
    overflow: 'hidden',
    paddingVertical: 9,
    position: 'relative'
  },
  tabItemSelected: {
    backgroundColor: Colors.gray[880]
  },
  tabLabel: {
    letterSpacing: 1
  }
})

export default function DesignDashboards() {
  return (
    <SSDevOnlyRoute>
      <DesignDashboardsScreen />
    </SSDevOnlyRoute>
  )
}
