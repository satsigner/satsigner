import { useQuery } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native'
import type { LayoutChangeEvent } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'

import { fetchForEvent } from '@/api/networkLog/recorder'
import { SSIconChevronLeft, SSIconChevronRight } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSExplorerCapabilityBanner from '@/components/SSExplorerCapabilityBanner'
import SSExplorerSection from '@/components/SSExplorerSection'
import SSIconButton from '@/components/SSIconButton'
import SSManualFetchButton from '@/components/SSManualFetchButton'
import SSModal from '@/components/SSModal'
import SSNumberInput from '@/components/SSNumberInput'
import SSSpiralBlocks from '@/components/SSSpiralBlocks'
import SSText from '@/components/SSText'
import { DIFFICULTY_ADJUSTMENT_INTERVAL } from '@/constants/consensus'
import { MS_PER_SECOND } from '@/constants/time'
import { useChainData } from '@/hooks/useChainData'
import { useExplorerServer } from '@/hooks/useExplorerNetwork'
import useMempoolOracle from '@/hooks/useMempoolOracle'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { Colors, Sizes, Typography } from '@/styles'
import { mainContainerPaddingHorizontalRatio } from '@/styles/layout'
import type {
  BlockDifficulty,
  DifficultyAdjustment
} from '@/types/models/Blockchain'
import type { Network } from '@/types/settings/blockchain'
import { parseDifficultyEpochFile } from '@/utils/difficultyEpochFile'
import {
  formatExplorerBackendSource,
  getExplorerCapability
} from '@/utils/explorerCapabilities'
import { formatDate, formatDifficulty, formatTimeFromNow } from '@/utils/format'
import { time } from '@/utils/time'
import { weightToVsize } from '@/utils/transaction'

const ADJUSTMENT_WHY_KEY = 'explorer.capability.difficultyAdjustment.why'
const ADJUSTMENT_FIX_KEY = 'explorer.capability.difficultyAdjustment.fix'

const DATA_LINK = 'https://pvxg.net/bitcoin_data/difficulty_epochs/'
const MAX_EPOCH = 426
const SPIRAL_NETWORK: Network = 'bitcoin'

async function fetchDifficultyEpoch(epoch: number): Promise<BlockDifficulty[]> {
  const fileName = `rcp_bitcoin_block_data_${(
    epoch * DIFFICULTY_ADJUSTMENT_INTERVAL
  )
    .toString()
    .padStart(7, '0')}.json`
  const response = await fetchForEvent(
    'explorerDifficultyFetch',
    DATA_LINK + fileName
  )
  const [items] = parseDifficultyEpochFile(await response.json())
  return items.map((value) => ({
    chainWork: value[3].chainwork,
    cycleHeight: value[7].block_in_cycle,
    height: value[0].height,
    nonce: value[4].nonce,
    size: value[5].size,
    timeDifference: value[8].time_difference,
    timestamp: value[1].time,
    txCount: value[2].nTx,
    weight: value[6].weight
  }))
}

function ExplorerDifficulty() {
  const { network, server } = useExplorerServer()
  const mempoolOracle = useMempoolOracle(network)
  const {
    data: chainData,
    isError: isChainError,
    isFetching: isFetchingChain,
    refetch: refetchChain
  } = useChainData()
  const adjustmentCapability = getExplorerCapability(
    server.backend,
    'difficultyAdjustment'
  )

  const { width } = useWindowDimensions()
  const CANVAS_WIDTH = width
  const canvasBleed = width * mainContainerPaddingHorizontalRatio
  const [canvasHeight, setCanvasHeight] = useState(0)

  const [inputEpoch, setInputEpoch] = useState(MAX_EPOCH.toString())
  const [fetchedEpoch, setFetchedEpoch] = useState<string | null>(null)
  const [loadAdjustment, setLoadAdjustment] = useState(false)
  const [modalVisible, setModalVisible] = useState(false)
  const [selectedBlock, setSelectedBlock] = useState<BlockDifficulty | null>(
    null
  )

  const { data: difficultyAdjustment, isLoading: isLoadingAdjustment } =
    useQuery<DifficultyAdjustment>({
      enabled: loadAdjustment,
      queryFn: () => mempoolOracle.getDifficultyAdjustment(),
      queryKey: ['difficulty-adjustment', network],
      staleTime: time.minutes(5)
    })

  const { data: epochData, isLoading } = useQuery<BlockDifficulty[]>({
    enabled: fetchedEpoch !== null,
    queryFn: () => fetchDifficultyEpoch(Number(fetchedEpoch)),
    queryKey: ['difficulty-epoch', fetchedEpoch],
    staleTime: time.infinity
  })

  const data = epochData ?? []
  const [firstBlock] = data
  const lastBlock = data.at(-1)

  const heightStart = firstBlock?.height.toString() ?? '?'
  const heightEnd = lastBlock?.height.toString() ?? '?'
  const dateStart = firstBlock
    ? formatDate(firstBlock.timestamp * MS_PER_SECOND)
    : '?'
  const dateEnd = lastBlock
    ? formatDate(lastBlock.timestamp * MS_PER_SECOND)
    : '?'

  const tn = _tn('explorer.difficulty')
  const tnTime = _tn('time')

  const averageBlockTime = difficultyAdjustment
    ? `~${tnTime('minutes', {
        value: (difficultyAdjustment.timeAvg / MS_PER_SECOND / 60).toFixed(1)
      })}`
    : '?'

  const remainingTime = (() => {
    if (!difficultyAdjustment) {
      return '?'
    }
    const [value, timeUnit] = formatTimeFromNow(
      difficultyAdjustment.remainingTime
    )
    if (value.toFixed(1) === '1.0') {
      return `~${tnTime(`${timeUnit}`)}`
    }
    return `~${tnTime(`${timeUnit}s`, { value: value.toFixed(4) })}`
  })()

  const epochNumber = Number(inputEpoch)
  const atMinEpoch = epochNumber <= 0
  const atMaxEpoch = epochNumber >= MAX_EPOCH
  const backendSourceLabel = formatExplorerBackendSource(
    server.name,
    server.backend
  )

  // Epochs come from pvxg.net only after the user loads the spiral once.
  const isSpiralLoaded = fetchedEpoch !== null

  function showEpoch(epoch: string) {
    setInputEpoch(epoch)
    if (isSpiralLoaded) {
      setFetchedEpoch(epoch)
    }
  }

  function nextEpoch() {
    showEpoch(Math.min(MAX_EPOCH, Number(inputEpoch) + 1).toString())
  }

  function previousEpoch() {
    showEpoch(Math.max(0, Number(inputEpoch) - 1).toString())
  }

  function fetchEpoch() {
    Keyboard.dismiss()
    setFetchedEpoch(inputEpoch)
  }

  function enableAdjustment() {
    setLoadAdjustment(true)
  }

  function selectBlock(block: BlockDifficulty) {
    setModalVisible(true)
    setSelectedBlock(block)
  }

  function closeModal() {
    setModalVisible(false)
  }

  // The keyboard shrinks the container while the epoch
  // input is focused. Keeping the largest height clips the spiral instead of
  // resizing it or unmounting it at zero height.
  function handleCanvasContainerLayout(event: LayoutChangeEvent) {
    const { height } = event.nativeEvent.layout
    setCanvasHeight((current) => Math.max(current, height))
  }

  function fetchData() {
    void refetchChain()
  }

  return (
    <KeyboardAvoidingView
      automaticOffset
      behavior="padding"
      style={styles.keyboardAvoider}
    >
      <SSMainLayout style={styles.mainContainer}>
        <Stack.Screen
          options={{
            headerTitle: () => <SSText uppercase>{tn('title')}</SSText>
          }}
        />
        <SSExplorerSection
          title={tn('tipDifficulty')}
          source="backend"
          sourceLabel={backendSourceLabel}
        >
          <SSText weight="bold">
            {chainData?.difficulty
              ? formatDifficulty(chainData.difficulty)
              : '--'}
          </SSText>
          <SSText color="muted" size="xs">
            {tn('tipHeight', {
              height: chainData?.height?.toLocaleString() ?? '--'
            })}
          </SSText>
          {isChainError ? (
            <SSText size="sm" color="muted">
              {t('explorer.tipLoadError')}
            </SSText>
          ) : null}
          <SSManualFetchButton
            loading={isFetchingChain}
            network={network}
            onPress={fetchData}
          />
        </SSExplorerSection>

        {!loadAdjustment ? (
          <SSExplorerCapabilityBanner
            why={t(adjustmentCapability.whyKey ?? ADJUSTMENT_WHY_KEY)}
            fix={t(adjustmentCapability.fixKey ?? ADJUSTMENT_FIX_KEY)}
            onLoad={enableAdjustment}
            loading={isLoadingAdjustment}
          />
        ) : (
          <SSVStack gap="xs">
            <SSHStack gap="none" justifyBetween style={styles.headerContainer}>
              <SSVStack gap="none">
                <SSText weight="bold">{averageBlockTime}</SSText>
                <SSText color="muted" size="xs" style={styles.headerCaption}>
                  {tn('avgBlock')}
                </SSText>
              </SSVStack>
              <SSVStack gap="none">
                <SSText weight="bold" style={styles.headerRight}>
                  {remainingTime}
                </SSText>
                <SSText
                  color="muted"
                  size="xs"
                  style={[styles.headerCaption, styles.headerRight]}
                >
                  {tn('nextAdjustment')}
                </SSText>
              </SSVStack>
            </SSHStack>
            <SSText
              size="xxs"
              style={[styles.sourceLabel, styles.headerSource]}
            >
              mempool.space
            </SSText>
          </SSVStack>
        )}

        {!isSpiralLoaded ? (
          <SSVStack gap="sm" style={styles.spiralPrompt}>
            <SSText size="sm" color="muted" center>
              {tn('spiralPrompt')}
            </SSText>
            <SSButton
              variant="outline"
              label={tn('loadSpiral')}
              onPress={fetchEpoch}
            />
            <SSText size="xxs" center color="muted">
              {tn('spiralSource')}
            </SSText>
            <SSText size="xxs" center color="muted">
              {tn('spiralMainnetOnly')}
            </SSText>
          </SSVStack>
        ) : (
          <View
            style={[styles.canvasContainer, { marginHorizontal: -canvasBleed }]}
            onLayout={handleCanvasContainerLayout}
          >
            {canvasHeight > 0 ? (
              <SSSpiralBlocks
                data={data}
                loading={isLoading}
                maxBlocksPerSpiral={DIFFICULTY_ADJUSTMENT_INTERVAL}
                canvasWidth={CANVAS_WIDTH}
                canvasHeight={canvasHeight}
                onBlockPress={selectBlock}
              />
            ) : null}
          </View>
        )}

        <SSVStack gap="none">
          <SSVStack gap="none" style={styles.footerContainer}>
            <SSHStack gap="xs" style={styles.dateContainer}>
              <SSText color="muted">{tn('epoch')}</SSText>
              <SSText weight="bold">{fetchedEpoch ?? inputEpoch}</SSText>
            </SSHStack>
            {isSpiralLoaded ? (
              <>
                <SSText center weight="bold">
                  {dateStart} - {dateEnd}
                </SSText>
                <SSHStack gap="xs" style={styles.dateContainer}>
                  <SSText color="muted">{tn('blockFrom')}</SSText>
                  <SSText weight="bold">{heightStart}</SSText>
                  <SSText color="muted">{tn('blockTo')}</SSText>
                  <SSText weight="bold">{heightEnd}</SSText>
                </SSHStack>
                <SSText size="xxs" center style={styles.sourceLabel}>
                  pvxg.net
                </SSText>
                <SSText size="xxs" center style={styles.sourceLabel}>
                  {tn('spiralMainnetOnly')}
                </SSText>
              </>
            ) : null}
          </SSVStack>
          <SSVStack gap="sm">
            <SSHStack gap="sm" style={styles.navRow}>
              <SSIconButton
                disabled={atMinEpoch}
                style={[
                  styles.navButton,
                  atMinEpoch ? styles.navButtonDisabled : null
                ]}
                onPress={previousEpoch}
              >
                <SSIconChevronLeft
                  height={18}
                  width={18}
                  stroke={atMinEpoch ? Colors.gray[600] : Colors.white}
                />
              </SSIconButton>
              <View style={styles.navInput}>
                <SSNumberInput
                  variant="outline"
                  align="center"
                  min={0}
                  max={MAX_EPOCH}
                  value={inputEpoch}
                  onChangeText={setInputEpoch}
                  returnKeyType="done"
                />
              </View>
              <SSIconButton
                disabled={atMaxEpoch}
                style={[
                  styles.navButton,
                  atMaxEpoch ? styles.navButtonDisabled : null
                ]}
                onPress={nextEpoch}
              >
                <SSIconChevronRight
                  height={18}
                  width={18}
                  stroke={atMaxEpoch ? Colors.gray[600] : Colors.white}
                />
              </SSIconButton>
            </SSHStack>
            <SSButton
              label={tn('fetch')}
              variant="outline"
              onPress={fetchEpoch}
              loading={isLoading}
              disabled={!isSpiralLoaded || inputEpoch === fetchedEpoch}
            />
          </SSVStack>
        </SSVStack>
        <SSModal
          visible={modalVisible}
          fullOpacity
          label={t('common.close')}
          onClose={closeModal}
        >
          <SSVStack style={styles.modalContainer}>
            <BlockDetails block={selectedBlock} onClose={closeModal} />
          </SSVStack>
        </SSModal>
      </SSMainLayout>
    </KeyboardAvoidingView>
  )
}

type BlockDetailsProps = {
  block: BlockDifficulty | null
  onClose: () => void
}

function BlockDetails({ block, onClose }: BlockDetailsProps) {
  if (block === null) {
    return null
  }

  const columnStyle = styles.blockDetailsColumn

  const tn = _tn('explorer.difficulty.blockDetails')

  const blockHeight = block.height

  function openBlock() {
    onClose()
    router.push({
      params: { block: blockHeight, network: SPIRAL_NETWORK },
      pathname: '/explorer/block/[block]'
    })
  }

  return (
    <>
      <SSText center uppercase weight="bold">
        {tn('title')}
      </SSText>
      <SSHStack style={styles.blockDetailsSectionGroup}>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('height')}</SSText>
          <SSText weight="bold">{block.height}</SSText>
        </SSVStack>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('cycleHeight')}</SSText>
          <SSText weight="bold">{block.cycleHeight}</SSText>
        </SSVStack>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('date')}</SSText>
          <SSText weight="bold">
            {formatDate(block.timestamp * MS_PER_SECOND)}
          </SSText>
        </SSVStack>
      </SSHStack>
      <SSHStack style={styles.blockDetailsSectionGroup}>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('txs')}</SSText>
          <SSText weight="bold">{block.txCount}</SSText>
        </SSVStack>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('size')}</SSText>
          <SSText weight="bold">{block.size}</SSText>
        </SSVStack>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('weight')}</SSText>
          <SSText weight="bold">{block.weight}</SSText>
        </SSVStack>
      </SSHStack>
      <SSHStack style={styles.blockDetailsSectionGroup}>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('nonce')}</SSText>
          <SSText weight="bold">{block.nonce}</SSText>
        </SSVStack>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('time')}</SSText>
          <SSText weight="bold">{block.timeDifference}s</SSText>
        </SSVStack>
        <SSVStack gap="none" style={columnStyle}>
          <SSText color="muted">{tn('vsize')}</SSText>
          <SSText weight="bold">{weightToVsize(block.weight)}</SSText>
        </SSVStack>
      </SSHStack>
      <SSVStack gap="none">
        <SSText color="muted">{tn('chainWork')}</SSText>
        <SSText style={styles.chainWork}>{block.chainWork}</SSText>
      </SSVStack>
      <SSButton
        label={t('explorer.difficulty.viewBlock')}
        onPress={openBlock}
        variant="secondary"
      />
    </>
  )
}

const styles = StyleSheet.create({
  blockDetailsColumn: {
    flex: 1
  },
  blockDetailsSectionGroup: {
    alignItems: 'flex-start',
    gap: 0,
    width: '100%'
  },
  canvasContainer: {
    flex: 1,
    marginTop: 24,
    overflow: 'hidden'
  },
  chainWork: {
    color: Colors.gray['100'],
    fontFamily: Typography.geistMonoRegular
  },
  dateContainer: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  footerContainer: {
    justifyContent: 'center'
  },
  headerCaption: {
    flexShrink: 1
  },
  headerContainer: {
    alignItems: 'flex-start'
  },
  headerRight: {
    textAlign: 'right'
  },
  headerSource: {
    marginTop: 4,
    textAlign: 'right'
  },
  keyboardAvoider: {
    flex: 1
  },
  mainContainer: {
    paddingBottom: 20,
    paddingTop: 10
  },
  modalContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    width: '100%'
  },
  navButton: {
    alignItems: 'center',
    borderColor: Colors.gray[700],
    borderCurve: 'continuous',
    borderRadius: 8,
    borderWidth: 1,
    height: Sizes.textInput.height.default,
    justifyContent: 'center',
    width: Sizes.textInput.height.default
  },
  navButtonDisabled: {
    borderColor: Colors.gray[800],
    opacity: 0.55
  },
  navInput: {
    flex: 1
  },
  navRow: {
    alignItems: 'center'
  },
  sourceLabel: {
    color: Colors.gray['500'],
    opacity: 0.9
  },
  spiralPrompt: {
    alignItems: 'center',
    marginVertical: 24
  }
})

export default ExplorerDifficulty
