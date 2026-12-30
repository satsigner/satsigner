import * as Clipboard from 'expo-clipboard'
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import { SSIconEyeOn } from '@/components/icons'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSLabelConflict, { detectConflcits } from '@/components/SSLabelConflict'
import type { Conflict } from '@/components/SSLabelConflict'
import SSModal from '@/components/SSModal'
import SSText from '@/components/SSText'
import useNostrSync from '@/hooks/useNostrSync'
import SSHStack from '@/layouts/SSHStack'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { Colors } from '@/styles'
import type { Bip329FileType, Label } from '@/types/bips/329'
import { bip329FileTypes } from '@/types/bips/329'
import type { AccountSearchParams } from '@/types/navigation/searchParams'
import {
  bip329importMimes,
  bip329parser,
  withStoredFields
} from '@/utils/bip329'
import { pickFile } from '@/utils/filesystem'

export default function ImportLabels() {
  const { id: accountId } = useLocalSearchParams<AccountSearchParams>()

  const [account, importLabelsToAccount] = useAccountsStore(
    useShallow((state) => [
      state.accounts.find((_account) => _account.id === accountId),
      state.importLabels
    ])
  )

  const { sendLabelsToNostr } = useNostrSync()

  const [importType, setImportType] = useState<Bip329FileType>('JSONL')
  const [importContent, setImportContent] = useState('')
  const [invalidContent, setInvalidContent] = useState(false)
  const [successMsgVisible, setSuccessMsgVisible] = useState(false)

  const [showConflictSolver, setShowConflictSolver] = useState(false)
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [pendingLabels, setPendingLabels] = useState<Label[]>([])

  const [importCount, setImportCount] = useState(0)
  const [importCountTotal, setImportCountTotal] = useState(0)

  function importLabels(labels: Label[]) {
    const importCount = importLabelsToAccount(accountId, labels)
    setImportCount(importCount)
    setImportCountTotal(labels.length)
    setSuccessMsgVisible(true)
    // Publish the account as it is after the import: the render-time copy
    // still has the old labels, so its backup fingerprint would be unchanged.
    const importedAccount = useAccountsStore
      .getState()
      .accounts.find((stored) => stored.id === accountId)
    void sendLabelsToNostr(importedAccount)
  }

  function tryImportLabels(content: string) {
    const currentLabels = Object.values(account?.labels || [])
    const labels = withStoredFields(
      bip329parser[importType](content),
      currentLabels
    )
    const conflicts = detectConflcits(currentLabels, labels)
    if (conflicts.length > 0) {
      setPendingLabels(labels)
      setConflicts(conflicts)
      setShowConflictSolver(true)
    } else {
      importLabels(labels)
    }
  }

  function importLabelsWithConflicts(resolvedLabels: Label[]) {
    const labelsDict: Record<Label['ref'], Label> = {}
    for (const label of pendingLabels) {
      labelsDict[label.ref] = label
    }
    for (const label of resolvedLabels) {
      labelsDict[label.ref] = label
    }
    importLabels(Object.values(labelsDict))
    setShowConflictSolver(false)
  }

  function handleImport() {
    if (!importContent) {
      return
    }
    if (invalidContent) {
      toast.error(t('account.import.labelsInvalidFormat'))
      return
    }
    try {
      tryImportLabels(importContent)
    } catch {
      toast.error(t('account.import.labelsInvalidFormat'))
    }
  }

  async function importLabelsFromFile() {
    const type = bip329importMimes[importType]
    const fileContent = await pickFile({ type })
    if (!fileContent) {
      return
    }
    setImportContent(fileContent)

    try {
      bip329parser[importType](fileContent)
      setInvalidContent(false)
    } catch {
      setInvalidContent(true)
      toast.error(t('account.import.labelsInvalidFormat'))
    }
  }

  async function pasteFromClipboard() {
    const text = await Clipboard.getStringAsync()
    if (!text) {
      toast.error(t('account.import.labelsEmptyClipboard'))
      return
    }
    setImportContent(text)

    let foundValidType = false
    for (const type of bip329FileTypes) {
      try {
        bip329parser[type](text)
        setImportType(type)
        setInvalidContent(false)
        foundValidType = true
        break
      } catch {
        //
      }
    }

    if (!foundValidType) {
      setInvalidContent(true)
      toast.error(t('account.import.labelsInvalidFormat'))
    }
  }

  function updateImportType(type: Bip329FileType) {
    setImportType(type)
    if (!importContent) {
      return
    }
    try {
      bip329parser[type](importContent)
      setInvalidContent(false)
    } catch {
      setInvalidContent(true)
      toast.error(t('account.import.labelsInvalidFormat'))
    }
  }

  if (!account || !accountId) {
    return <Redirect href="/" />
  }

  function handleBack() {
    router.back()
  }

  return (
    <ScrollView style={{ width: '100%' }}>
      <Stack.Screen
        options={{
          headerRight: undefined,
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
      <SSVStack style={{ padding: 20 }}>
        <SSText center uppercase color="muted">
          {t('account.import.labels')}
        </SSText>
        <SSHStack gap="sm" style={{ paddingHorizontal: 20 }}>
          {bip329FileTypes.map((type) => (
            <View key={type} style={styles.fileTypeOption}>
              <SSCheckbox
                label={type}
                selected={importType === type}
                onPress={() => updateImportType(type)}
              />
            </View>
          ))}
        </SSHStack>
        {importContent && (
          <SSVStack>
            <View
              style={{
                backgroundColor: Colors.gray[950],
                borderColor: invalidContent ? Colors.error : Colors.gray[800],
                borderRadius: 5,
                borderWidth: 1,
                padding: 10
              }}
            >
              <SSText color="white" size="sm" type="mono">
                {importContent}
              </SSText>
            </View>
          </SSVStack>
        )}
        {importContent && !invalidContent ? (
          <SSVStack gap="sm">
            <SSButton
              label={t('common.import')}
              variant="secondary"
              onPress={handleImport}
            />
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => {
                setImportContent('')
                setInvalidContent(false)
              }}
            />
          </SSVStack>
        ) : (
          <SSVStack gap="sm">
            <SSButton
              label={t('common.pasteFromClipboard')}
              onPress={pasteFromClipboard}
            />
            <SSButton
              label={t('import.from', { name: importType })}
              variant="secondary"
              onPress={importLabelsFromFile}
            />
            <SSButton
              label={t('common.cancel')}
              variant="ghost"
              onPress={() => router.back()}
            />
          </SSVStack>
        )}
      </SSVStack>
      <SSModal
        visible={showConflictSolver}
        onClose={() => setShowConflictSolver(false)}
        fullOpacity
      >
        <SSLabelConflict
          conflicts={conflicts}
          onResolve={importLabelsWithConflicts}
        />
      </SSModal>
      <SSModal
        visible={successMsgVisible}
        label={t('common.close')}
        onClose={handleBack}
        fullOpacity
      >
        <SSVStack gap="lg" style={styles.successModalBody}>
          <SSText uppercase size="md" center weight="bold">
            {t('import.success', { importCount, total: importCountTotal })}
          </SSText>
        </SSVStack>
      </SSModal>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  fileTypeOption: {
    flex: 1
  },
  successModalBody: {
    flex: 1,
    justifyContent: 'center',
    width: '100%'
  }
})
