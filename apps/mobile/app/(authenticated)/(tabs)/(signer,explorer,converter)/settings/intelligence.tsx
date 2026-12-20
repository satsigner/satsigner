import { Stack } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { toast } from 'sonner-native'
import { useShallow } from 'zustand/react/shallow'

import type { ModelDownloadProgress } from '@/api/localLlmDownloader'
import type { ModelManifest } from '@/api/localLlmRuntime'
import SSButton from '@/components/SSButton'
import SSCheckbox from '@/components/SSCheckbox'
import SSRadioButton from '@/components/SSRadioButton'
import SSText from '@/components/SSText'
import { LOCAL_LLM_MODEL_CATALOG, findCatalogModel } from '@/constants/localLlm'
import SSMainLayout from '@/layouts/SSMainLayout'
import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import {
  deleteDownloadedModel,
  downloadAndVerifyModel,
  isModelDownloaded,
  unloadLocalLlm
} from '@/services/localIntelligence'
import { useLocalChatStore } from '@/store/localChat'
import { useSettingsStore } from '@/store/settings'
import { Colors } from '@/styles'

const BYTES_PER_GB = 1024 * 1024 * 1024

function formatModelSize(sizeBytes: number): string {
  return `${(sizeBytes / BYTES_PER_GB).toFixed(2)} GB`
}

export default function IntelligenceSettings() {
  const [
    localLlmEnabled,
    setLocalLlmEnabled,
    localLlmModelId,
    setLocalLlmModelId
  ] = useSettingsStore(
    useShallow((state) => [
      state.localLlmEnabled,
      state.setLocalLlmEnabled,
      state.localLlmModelId,
      state.setLocalLlmModelId
    ])
  )
  const sessionCount = useLocalChatStore((state) => state.sessions.length)
  const clearAllSessions = useLocalChatStore((state) => state.clearAllSessions)

  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ModelDownloadProgress | null>(null)
  const [downloadedByModelId, setDownloadedByModelId] = useState<
    Record<string, boolean>
  >({})

  const selectedManifest = findCatalogModel(localLlmModelId)
  const selectedDownloaded = downloadedByModelId[selectedManifest.model_id]

  async function refreshDownloadStatus(manifest: ModelManifest) {
    const cached = await isModelDownloaded(manifest)
    setDownloadedByModelId((prev) => ({
      ...prev,
      [manifest.model_id]: cached
    }))
  }

  function handleToggleEnabled() {
    const next = !localLlmEnabled
    setLocalLlmEnabled(next)
    if (!next) {
      void unloadLocalLlm()
    } else {
      void refreshDownloadStatus(selectedManifest)
    }
  }

  function handleSelectModel(manifest: ModelManifest) {
    setLocalLlmModelId(manifest.model_id)
    void refreshDownloadStatus(manifest)
  }

  async function handleDownloadSelected() {
    setDownloadingId(selectedManifest.model_id)
    setProgress(null)
    try {
      await downloadAndVerifyModel(selectedManifest, setProgress)
      setDownloadedByModelId((prev) => ({
        ...prev,
        [selectedManifest.model_id]: true
      }))
      toast.success(t('settings.intelligence.downloadSuccess'))
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      toast.error(t('settings.intelligence.downloadFailed'), {
        description: reason
      })
    } finally {
      setDownloadingId(null)
      setProgress(null)
    }
  }

  async function handleDeleteSelected() {
    try {
      await deleteDownloadedModel(selectedManifest)
      setDownloadedByModelId((prev) => ({
        ...prev,
        [selectedManifest.model_id]: false
      }))
      toast.success(t('settings.intelligence.deleteSuccess'))
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      toast.error(t('settings.intelligence.deleteFailed'), {
        description: reason
      })
    }
  }

  function handleClearSessions() {
    clearAllSessions()
    toast.success(t('settings.intelligence.sessionsCleared'))
  }

  const downloadPercent = progress ? Math.round(progress.fraction * 100) : 0

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: undefined,
          headerTitle: () => (
            <SSText uppercase>{t('settings.intelligence.title')}</SSText>
          )
        }}
      />
      <SSMainLayout>
        <ScrollView showsVerticalScrollIndicator={false}>
          <SSVStack gap="lg" style={styles.content}>
            <SSText color="muted">
              {t('settings.intelligence.description')}
            </SSText>

            <SSCheckbox
              label={t('settings.intelligence.enabled')}
              description={t('settings.intelligence.enabledDescription')}
              selected={localLlmEnabled}
              onPress={handleToggleEnabled}
            />

            {localLlmEnabled ? (
              <SSVStack gap="lg">
                <SSVStack gap="sm">
                  <SSText uppercase>
                    {t('settings.intelligence.modelSectionTitle')}
                  </SSText>
                  <SSText color="muted" size="sm">
                    {t('settings.intelligence.modelSectionDescription')}
                  </SSText>
                  <SSVStack gap="sm">
                    {LOCAL_LLM_MODEL_CATALOG.map((manifest) => (
                      <SSVStack key={manifest.model_id} gap="xs">
                        <SSRadioButton
                          variant="outline"
                          label={manifest.display_name ?? manifest.model_id}
                          selected={localLlmModelId === manifest.model_id}
                          onPress={() => handleSelectModel(manifest)}
                        />
                        <SSText color="muted" size="xs">
                          {t('settings.intelligence.modelSpecs', {
                            minRamGb: manifest.min_ram_gb,
                            quantization: manifest.quantization,
                            size: formatModelSize(manifest.size_bytes)
                          })}
                        </SSText>
                      </SSVStack>
                    ))}
                  </SSVStack>
                </SSVStack>

                <View style={styles.card}>
                  <SSVStack gap="sm">
                    <SSText uppercase size="xs" color="muted">
                      {t('settings.intelligence.storageTitle')}
                    </SSText>
                    <SSText size="sm">
                      {selectedDownloaded
                        ? t('settings.intelligence.statusDownloaded')
                        : t('settings.intelligence.statusNotDownloaded')}
                    </SSText>
                    {downloadingId ? (
                      <SSText size="xs" color="muted">
                        {t('settings.intelligence.downloadingProgress', {
                          percent: downloadPercent
                        })}
                      </SSText>
                    ) : null}
                    <SSButton
                      label={t('settings.intelligence.downloadButton')}
                      variant="secondary"
                      loading={downloadingId !== null}
                      disabled={downloadingId !== null}
                      onPress={() => void handleDownloadSelected()}
                    />
                    {selectedDownloaded ? (
                      <SSButton
                        label={t('settings.intelligence.deleteModelButton')}
                        variant="outline"
                        disabled={downloadingId !== null}
                        onPress={() => void handleDeleteSelected()}
                      />
                    ) : null}
                  </SSVStack>
                </View>

                <View style={styles.card}>
                  <SSVStack gap="sm">
                    <SSText uppercase size="xs" color="muted">
                      {t('settings.intelligence.privacyGuaranteesTitle')}
                    </SSText>
                    <SSText size="xs" color="muted">
                      {t('settings.intelligence.privacyGuaranteesBody')}
                    </SSText>
                  </SSVStack>
                </View>

                {sessionCount > 0 ? (
                  <SSButton
                    label={t('settings.intelligence.clearSessionsButton', {
                      count: sessionCount
                    })}
                    variant="danger"
                    onPress={handleClearSessions}
                  />
                ) : null}
              </SSVStack>
            ) : null}
          </SSVStack>
        </ScrollView>
      </SSMainLayout>
    </>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.gray[925],
    borderColor: Colors.gray[800],
    borderRadius: 8,
    borderWidth: 1,
    padding: 14
  },
  content: {
    paddingBottom: 32
  }
})
