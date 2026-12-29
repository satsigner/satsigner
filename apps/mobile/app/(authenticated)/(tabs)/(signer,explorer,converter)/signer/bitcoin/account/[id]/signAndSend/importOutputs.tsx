import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { toast } from 'sonner-native'

import SSButton from '@/components/SSButton'
import SSText from '@/components/SSText'
import SSHStack from '@/layouts/SSHStack'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t, tn as _tn } from '@/locales'
import { useAccountsStore } from '@/store/accounts'
import { useTransactionBuilderStore } from '@/store/transactionBuilder'
import { Colors } from '@/styles'
import { formatMessage } from '@/utils/notice'
import { getImportedOutputsError } from '@/utils/outputImport'
import { parseTXOutputs } from '@/utils/parse'

const tn = _tn('transaction.build.options.importOutputs')

function ImportOuputs() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const network = useAccountsStore(
    (state) => state.accounts.find((account) => account.id === id)?.network
  )
  const [importedText, setImportedText] = useState('')

  const addOutput = useTransactionBuilderStore((state) => state.addOutput)

  const importedOutputs = parseTXOutputs(importedText)
  const importError =
    network && getImportedOutputsError(importedOutputs, network)
  const canImport =
    network !== undefined && importedOutputs.length > 0 && !importError

  async function readFromClipboard() {
    const text = await Clipboard.getStringAsync()
    if (!text.trim()) {
      toast.error(t('common.error.noClipboardData'))
      return
    }
    setImportedText(text)
  }

  function importOutputs() {
    for (const output of importedOutputs) {
      addOutput(output)
    }
    router.back()
  }

  function cancel() {
    router.back()
  }

  return (
    <SSMainLayout style={{ paddingBottom: 24, paddingTop: 12 }}>
      <SSVStack justifyBetween>
        <SSVStack>
          <SSText uppercase center size="lg">
            {tn('title')}
          </SSText>
          <ScrollView>
            <View
              style={{
                backgroundColor: Colors.gray[950],
                borderRadius: 5,
                minHeight: 400,
                padding: 10
              }}
            >
              <SSText color="white" size="md" type="mono">
                {importedText || tn('emptyContent')}
              </SSText>
            </View>
          </ScrollView>
          {importError ? (
            <SSText center style={{ color: Colors.warning }}>
              {formatMessage(importError)}
            </SSText>
          ) : null}
        </SSVStack>
        <SSVStack>
          <SSHStack>
            <SSButton
              label="PASTE"
              style={{ flexGrow: 1, width: '45%' }}
              onPress={readFromClipboard}
            />
            <SSButton
              label="SCAN QRCODE"
              style={{ flexGrow: 1, width: '45%' }}
              disabled
            />
          </SSHStack>
          <SSButton
            uppercase
            label={tn('button')}
            variant="secondary"
            onPress={importOutputs}
            disabled={!canImport}
          />
          <SSButton
            uppercase
            label={t('common.cancel')}
            variant="ghost"
            onPress={cancel}
          />
        </SSVStack>
      </SSVStack>
    </SSMainLayout>
  )
}

export default ImportOuputs
