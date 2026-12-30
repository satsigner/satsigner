import { useState } from 'react'
import { StyleSheet } from 'react-native'

import SSScrollView from '@/layouts/SSScrollView'
import SSVStack from '@/layouts/SSVStack'
import { t, tn } from '@/locales'
import { Colors } from '@/styles'
import type { Label } from '@/types/bips/329'

import SSButton from './SSButton'
import SSCheckbox from './SSCheckbox'
import SSText from './SSText'
import SSTextInput from './SSTextInput'

export type Conflict = [Label, Label] // [current, incoming]

type ConflictStrategy = (typeof conflictStrategies)[number]

type SSLabelConflictProps = {
  conflicts: Conflict[]
  onResolve: (labels: Label[]) => void
}

type SSLabelConflictItemProps = {
  conflict: Conflict
  conflictStrategy: ConflictStrategy
  conflictStrategyGlobal: ConflictStrategy
  finalLabel: string
  index: number
  onChangeLabel: (text: string) => void
  onSelectStrategy: (strategy: ConflictStrategy) => void
}

const conflictStrategies = ['current', 'incoming', 'merge', 'manual'] as const

const defaultStrategy: ConflictStrategy = 'incoming'

const tl = tn('account.import.labelConflict')

// this is meant to be used by the pages that will display the conflict solver,
// so they can detect any conflicts when importing labels manually via picking
// a file or via nostr sync.
export function detectConflcits(
  currentLabels: Label[],
  incomingLabels: Label[]
) {
  const currentLabelsDict = Object.fromEntries(
    currentLabels.map((label) => [label.ref, label])
  )

  const conflicts: Conflict[] = []
  for (const incoming of incomingLabels) {
    if (!currentLabelsDict[incoming.ref]) {
      continue
    }
    const current = currentLabelsDict[incoming.ref]
    if (current.label === '' || current.label === incoming.label) {
      continue
    }
    conflicts.push([current, incoming])
  }
  return conflicts
}

function solveConflict(
  current: Label,
  incoming: Label,
  strategy: ConflictStrategy
): Label {
  let label = ''
  switch (strategy) {
    case 'current': {
      ;({ label } = current)
      break
    }
    case 'incoming': {
      ;({ label } = incoming)
      break
    }
    case 'merge': {
      label = `${current.label}; ${incoming.label}`
      break
    }
    case 'manual': {
      label = ''
      break
    }
    default: {
      break
    }
  }
  return { ...current, ...incoming, label }
}

function solveConflicts(conflicts: Conflict[], strategy: ConflictStrategy) {
  return conflicts.map(([current, incoming]) =>
    solveConflict(current, incoming, strategy)
  )
}

function SSLabelConflictItem({
  conflict: [current, incoming],
  conflictStrategy,
  conflictStrategyGlobal,
  index,
  finalLabel,
  onChangeLabel,
  onSelectStrategy
}: SSLabelConflictItemProps) {
  return (
    <SSVStack gap="md" style={styles.labelItem}>
      <SSVStack gap="sm">
        <SSText uppercase weight="bold" size="lg">
          {tl('conflict', { index: index + 1 })}
        </SSText>
        <SSVStack gap="xs">
          <SSText size="md" weight="bold">
            {tl('object')}
          </SSText>
          <SSText type="mono">{`${current.type} - ${current.ref}`}</SSText>
        </SSVStack>
        <SSVStack gap="xs">
          <SSText weight="bold" size="md">
            {tl('current')}
          </SSText>
          <SSText
            size="md"
            style={[
              styles.box,
              conflictStrategyGlobal === 'manual'
                ? bgStyles['current'][conflictStrategy]
                : bgStyles['current'][conflictStrategyGlobal]
            ]}
          >
            {current.label}
          </SSText>
        </SSVStack>
        <SSVStack gap="xs">
          <SSText weight="bold" size="md">
            {tl('incoming')}
          </SSText>
          <SSText
            size="md"
            style={[
              styles.box,
              conflictStrategyGlobal === 'manual'
                ? bgStyles['incoming'][conflictStrategy]
                : bgStyles['incoming'][conflictStrategyGlobal]
            ]}
          >
            {incoming.label}
          </SSText>
        </SSVStack>
      </SSVStack>
      {conflictStrategyGlobal === 'manual' && (
        <SSVStack gap="xs">
          <SSText size="md">{tl('manualSelection')}</SSText>
          <SSVStack gap="sm">
            {conflictStrategies.map((strategy) => (
              <SSCheckbox
                key={strategy}
                selected={strategy === conflictStrategy}
                label={strategy}
                onPress={() => onSelectStrategy(strategy)}
                unFillColor={Colors.gray[400]}
                fillColor={Colors.gray[400]}
              />
            ))}
          </SSVStack>
        </SSVStack>
      )}
      {conflictStrategyGlobal === 'manual' && conflictStrategy === 'manual' && (
        <SSTextInput
          size="small"
          value={finalLabel}
          onChangeText={(text) => onChangeLabel(text)}
          placeholder={tl('manualInput')}
          style={finalLabel === '' ? styles.invalidInput : {}}
        />
      )}
      <SSVStack gap="xs">
        <SSText size="md" weight="bold">
          {tl('result')}
        </SSText>
        <SSText
          size="md"
          style={[styles.box, finalLabel ? styles.info : styles.none]}
        >
          {finalLabel || ' '}
        </SSText>
      </SSVStack>
    </SSVStack>
  )
}

function SSLabelConflict({ conflicts, onResolve }: SSLabelConflictProps) {
  const [conflictStrategy, setConflictStrategy] =
    useState<ConflictStrategy>(defaultStrategy)
  const [conflictStrategyPerLabel, setConflictStrategyPerLabel] = useState<
    ConflictStrategy[]
  >([])
  const [results, setResults] = useState<Label[]>(() =>
    solveConflicts(conflicts, defaultStrategy)
  )
  const [solvedConflicts, setSolvedConflicts] = useState(conflicts)
  const [solvedStrategy, setSolvedStrategy] = useState(conflictStrategy)
  const [stage, setStage] = useState<'selection' | 'preview'>('selection')

  if (conflicts !== solvedConflicts || conflictStrategy !== solvedStrategy) {
    setSolvedConflicts(conflicts)
    setSolvedStrategy(conflictStrategy)
    setResults(solveConflicts(conflicts, conflictStrategy))

    if (
      conflictStrategy.length !== conflictStrategyPerLabel.length &&
      conflictStrategy === 'manual'
    ) {
      setConflictStrategyPerLabel(
        Array.from<ConflictStrategy>({ length: conflicts.length }).fill(
          'manual'
        )
      )
    }
  }

  function solveConflictByIndex(strategy: ConflictStrategy, index: number) {
    const [current, incoming] = conflicts[index]
    const solved = solveConflict(current, incoming, strategy)

    const newResults = [...results]
    newResults[index] = solved
    setResults(newResults)

    const newLabelStrategies = [...conflictStrategyPerLabel]
    newLabelStrategies[index] = strategy
    setConflictStrategyPerLabel(newLabelStrategies)
  }

  function solveConflictManually(label: string, index: number) {
    const newResults = [...results]
    newResults[index] = { ...newResults[index], label }
    setResults(newResults)
  }

  return (
    <SSVStack widthFull style={styles.shrinkable}>
      {stage === 'selection' && (
        <SSVStack>
          <SSVStack gap="none">
            <SSText size="md">
              {tl('intro', { count: conflicts.length })}
            </SSText>
            <SSText size="md">{tl('selection')}</SSText>
          </SSVStack>
          <SSVStack gap="sm">
            {conflictStrategies.map((strategy) => (
              <SSCheckbox
                key={strategy}
                selected={strategy === conflictStrategy}
                label={strategy}
                onPress={() => setConflictStrategy(strategy)}
              />
            ))}
          </SSVStack>
          <SSButton
            label={t('common.next')}
            variant="secondary"
            onPress={() => setStage('preview')}
          />
        </SSVStack>
      )}
      {stage !== 'selection' && (
        <SSVStack style={styles.shrinkable}>
          <SSScrollView>
            <SSVStack>
              {conflicts.map(([current, incoming], index) => (
                <SSLabelConflictItem
                  key={current.ref}
                  conflict={[current, incoming]}
                  conflictStrategyGlobal={conflictStrategy}
                  conflictStrategy={conflictStrategyPerLabel[index]}
                  finalLabel={results[index].label}
                  index={index}
                  onChangeLabel={(text) => solveConflictManually(text, index)}
                  onSelectStrategy={(strategy) =>
                    solveConflictByIndex(strategy, index)
                  }
                />
              ))}
            </SSVStack>
          </SSScrollView>
          <SSVStack gap="sm" style={{ width: '100%' }}>
            <SSButton
              label={t('common.back')}
              onPress={() => setStage('selection')}
              style={styles.button}
            />
            <SSButton
              label={t('common.confirm')}
              variant="secondary"
              disabled={results.some((label, index) => {
                const effectiveStrategy =
                  conflictStrategyPerLabel[index] ?? conflictStrategy
                return effectiveStrategy === 'manual' && label.label === ''
              })}
              onPress={() => onResolve(results)}
              style={styles.button}
            />
          </SSVStack>
        </SSVStack>
      )}
    </SSVStack>
  )
}

const styles = StyleSheet.create({
  accepted: {
    backgroundColor: Colors.softBarGreen
  },
  box: {
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 6
  },
  button: {
    width: '100%'
  },
  info: {
    backgroundColor: Colors.success
  },
  invalidInput: {
    borderColor: Colors.error,
    borderWidth: 2
  },
  labelItem: {
    backgroundColor: '#333',
    borderRadius: 4,
    padding: 8
  },
  none: {
    backgroundColor: Colors.gray[400]
  },
  rejected: {
    backgroundColor: Colors.softBarRed
  },
  shrinkable: {
    flexShrink: 1
  }
})

const bgStyles = {
  current: {
    current: styles.accepted,
    incoming: styles.rejected,
    manual: styles.none,
    merge: styles.accepted
  },
  incoming: {
    current: styles.rejected,
    incoming: styles.accepted,
    manual: styles.none,
    merge: styles.accepted
  }
}

export default SSLabelConflict
