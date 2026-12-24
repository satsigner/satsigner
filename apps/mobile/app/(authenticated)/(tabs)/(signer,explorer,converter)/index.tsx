import { useFocusEffect, useRouter } from 'expo-router'
import type { Href } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSharedValue } from 'react-native-reanimated'

import SSConverterDashboard from '@/components/dashboard/SSConverterDashboard'
import SSExplorerDashboard from '@/components/dashboard/SSExplorerDashboard'
import SSSignerDashboard from '@/components/dashboard/SSSignerDashboard'
import SSButton from '@/components/SSButton'
import SSCameraModal from '@/components/SSCameraModal'
import SSManualFetchButton from '@/components/SSManualFetchButton'
import SSRevealItem from '@/components/SSRevealItem'
import SSText from '@/components/SSText'
import { navMenuGroups } from '@/constants/navItems'
import { useChainTip } from '@/hooks/useChainTip'
import { useConverterDashboardData } from '@/hooks/useConverterDashboardData'
import { useDashboardScan } from '@/hooks/useDashboardScan'
import {
  useExplorerDashboardData,
  useExplorerNetworkSelection
} from '@/hooks/useExplorerDashboardData'
import { RevealContext } from '@/hooks/useReveal'
import { useSignerDashboardData } from '@/hooks/useSignerDashboardData'
import { useTabSegment } from '@/hooks/useTabSegment'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'
import type { NavMenuItem } from '@/types/navigation/navMenu'
import { DEFAULT_TAB_SEGMENT } from '@/types/navigation/tabs'
import type {
  ConverterPriceChartInterval,
  DashboardSection
} from '@/types/ui/dashboard'
import { DEFAULT_CONVERTER_CHART_INTERVAL } from '@/utils/converterPriceChart'
import {
  getTabSegmentLabel,
  tabSegmentToDashboardSection
} from '@/utils/tabSegment'

// Buttons and dashboards hang from the same line under the title.
const BODY_OFFSET = 60

const BUTTON_ICON_SIZE = 16
const BUTTON_ICON_OPACITY = 0.4
const BUTTON_ICON_OPACITY_SOON = 0.18
const BUTTON_ICON_GAP = 10
const BUTTON_ICON_MARGIN_OFFSET = -8

function LiveSignerDashboard({
  onNavigate
}: {
  onNavigate: (route: Href) => void
}) {
  const data = useSignerDashboardData()
  const scan = useDashboardScan()
  return (
    <>
      <SSSignerDashboard
        data={data}
        onNavigate={onNavigate}
        onScan={scan.openScan}
      />
      <SSCameraModal
        visible={scan.cameraVisible}
        onClose={scan.closeScan}
        onContentScanned={scan.handleContentScanned}
        context="all"
        title={t('camera.scanQRCode')}
      />
    </>
  )
}

function LiveExplorerDashboard({
  onNavigate
}: {
  onNavigate: (route: Href) => void
}) {
  const { data, isFetching, refetch } = useExplorerDashboardData()
  const selectNetwork = useExplorerNetworkSelection()
  return (
    <SSVStack>
      <SSManualFetchButton
        loading={isFetching}
        network={data.network}
        onPress={refetch}
      />
      <SSExplorerDashboard
        data={data}
        onNavigate={onNavigate}
        onSelectNetwork={selectNetwork}
      />
    </SSVStack>
  )
}

function LiveConverterDashboard({
  onNavigate
}: {
  onNavigate: (route: Href) => void
}) {
  const [chartInterval, setChartInterval] =
    useState<ConverterPriceChartInterval>(DEFAULT_CONVERTER_CHART_INTERVAL)
  const data = useConverterDashboardData(chartInterval)
  const { chainQuery, network, refetchTip } = useChainTip()
  return (
    <SSVStack>
      <SSManualFetchButton
        loading={chainQuery.isFetching}
        network={network}
        onPress={refetchTip}
      />
      <SSConverterDashboard
        chartInterval={chartInterval}
        data={data}
        onChartIntervalChange={setChartInterval}
        onNavigate={onNavigate}
      />
    </SSVStack>
  )
}

function LiveSectionDashboard({
  section,
  onNavigate
}: {
  section: DashboardSection
  onNavigate: (route: Href) => void
}) {
  if (section === 'explorer') {
    return <LiveExplorerDashboard onNavigate={onNavigate} />
  }
  if (section === 'converter') {
    return <LiveConverterDashboard onNavigate={onNavigate} />
  }
  return <LiveSignerDashboard onNavigate={onNavigate} />
}

export default function Home() {
  const tabSegment = useTabSegment()
  const tab = getTabSegmentLabel(tabSegment)
  const section = tabSegmentToDashboardSection(tabSegment)
  const viewMode = useSettingsStore((state) => state.tabViewMode)
  const router = useRouter()
  const pages = navMenuGroups.find((group) => group.title === tab)?.items

  const revealsOnThisTab = tabSegment === DEFAULT_TAB_SEGMENT
  const revealTrigger = useSharedValue(0)

  useFocusEffect(
    useCallback(() => {
      if (revealsOnThisTab && revealTrigger.get() === 0) {
        revealTrigger.set(1)
      }
    }, [revealTrigger, revealsOnThisTab])
  )

  const handlePress = useCallback(
    (page: NavMenuItem) => {
      if (page.isSoon) {
        router.navigate({
          params: { title: page.title },
          pathname: '/upcoming'
        })
      } else if (page.url) {
        router.navigate(page.url)
      }
    },
    [router]
  )

  function handleNavigateRoute(route: Href) {
    router.navigate(route)
  }

  const isDashboard = viewMode === 'dashboard'
  const rootReveal = revealsOnThisTab
    ? { startIndex: 0, trigger: revealTrigger }
    : null
  const bodyReveal = revealsOnThisTab
    ? { startIndex: 1, trigger: revealTrigger }
    : null

  return (
    <RevealContext value={rootReveal}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <SSMainLayout style={styles.mainLayout}>
          <SSRevealItem index={0}>
            <SSHStack>
              <View style={styles.headerContainer}>
                <SSText
                  uppercase
                  size="2xl"
                  weight="light"
                  style={styles.headerText}
                >
                  {tab}
                </SSText>
              </View>
            </SSHStack>
          </SSRevealItem>
          {isDashboard ? (
            <RevealContext value={bodyReveal}>
              <View style={styles.body}>
                <LiveSectionDashboard
                  section={section}
                  onNavigate={handleNavigateRoute}
                />
              </View>
            </RevealContext>
          ) : (
            <SSVStack style={styles.body}>
              {pages?.map((page, index) => (
                <SSRevealItem
                  key={`${index}-${tab}/${page.title}`}
                  index={index + 1}
                >
                  <SSHStack>
                    <View style={styles.buttonContainer}>
                      <SSButton
                        icon={
                          <View style={styles.buttonContent}>
                            <View
                              style={[
                                styles.buttonIcon,
                                page.isSoon && styles.buttonIconSoon
                              ]}
                            >
                              <page.icon
                                width={BUTTON_ICON_SIZE}
                                height={BUTTON_ICON_SIZE}
                              />
                            </View>
                            <SSText
                              uppercase
                              style={[
                                styles.buttonText,
                                page.isSoon && styles.buttonTextSoon
                              ]}
                            >
                              {page.title}
                            </SSText>
                          </View>
                        }
                        onPress={() => handlePress(page)}
                        variant="elevated"
                        verticalIndex={index}
                        totalButtonsVertical={pages.length}
                      />
                    </View>
                  </SSHStack>
                </SSRevealItem>
              ))}
            </SSVStack>
          )}
        </SSMainLayout>
      </ScrollView>
    </RevealContext>
  )
}

const styles = StyleSheet.create({
  body: {
    marginTop: BODY_OFFSET
  },
  buttonContainer: {
    flex: 1
  },
  buttonContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: BUTTON_ICON_GAP,
    marginLeft: BUTTON_ICON_MARGIN_OFFSET
  },
  buttonIcon: {
    opacity: BUTTON_ICON_OPACITY
  },
  buttonIconSoon: {
    opacity: BUTTON_ICON_OPACITY_SOON
  },
  buttonText: {
    color: Colors.white
  },
  buttonTextSoon: {
    color: Colors.gray[450]
  },
  headerContainer: {
    alignItems: 'center',
    flex: 1
  },
  headerText: {
    color: Colors.gray[500],
    letterSpacing: 6,
    lineHeight: 26,
    textShadowColor: 'rgba(255,255,255,0.12)',
    textShadowOffset: { height: 0, width: 0 },
    textShadowRadius: 10
  },
  mainLayout: {
    flexGrow: 1,
    marginBottom: 50,
    paddingTop: 50
  }
})
