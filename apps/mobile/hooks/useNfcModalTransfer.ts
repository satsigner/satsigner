import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { toast } from 'sonner-native'

import { useNFCEmitter } from '@/hooks/useNFCEmitter'
import { useNFCReader } from '@/hooks/useNFCReader'
import { t } from '@/locales'
import type {
  NfcModalMode,
  NfcPayloadKind,
  NFCReadResult,
  NfcWriteTarget
} from '@/types/models/Nfc'
import { NfcCancelledError } from '@/utils/nfcError'
import { sanitizeScannedText } from '@/utils/parse'

type UseNfcModalTransferParams = {
  visible: boolean
  mode: NfcModalMode
  dataToWrite?: string
  payloadKind: NfcPayloadKind
  defaultWriteTarget: NfcWriteTarget
  onClose: () => void
  onContentRead: (content: string) => void
}

function getSanitizedNfcText(nfcData: NFCReadResult | null) {
  if (!nfcData?.text) {
    return null
  }
  return sanitizeScannedText(nfcData.text)
}

export function useNfcModalTransfer({
  visible,
  mode,
  dataToWrite,
  payloadKind,
  defaultWriteTarget,
  onClose,
  onContentRead
}: UseNfcModalTransferParams) {
  const {
    isEnabled: readerNfcEnabled,
    isHardwareSupported: readerHardware,
    isReading,
    progress: readProgress,
    readNFCTag,
    cancelNFCScan
  } = useNFCReader()
  const {
    isEmitting,
    emitNFCTag,
    cancelNFCScan: cancelNFCEmitterScan,
    isEnabled: emitterNfcEnabled,
    isHardwareSupported: emitterHardware,
    isHceSupported,
    progress: emitProgress
  } = useNFCEmitter()

  const autoStartedRef = useRef(false)
  const [writeTarget, setWriteTarget] = useState(defaultWriteTarget)

  const hardwareSupported = mode === 'read' ? readerHardware : emitterHardware
  const nfcEnabled = mode === 'read' ? readerNfcEnabled : emitterNfcEnabled
  const isActive = mode === 'read' ? isReading : isEmitting
  const activeProgress = mode === 'read' ? readProgress : emitProgress
  const canChooseWriteTarget = mode === 'write' && isHceSupported
  const activeWriteTarget = isHceSupported ? writeTarget : 'tag'

  async function startRead() {
    try {
      const text = getSanitizedNfcText(await readNFCTag())

      if (text === null) {
        toast.error(t('watchonly.read.nfcErrorNoData'))
        return
      }

      onContentRead(text)
      onClose()
      toast.success(t('watchonly.success.nfcRead'))
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        return
      }
      const errorMessage = error instanceof Error ? error.message : undefined
      toast.error(errorMessage ?? t('nfc.error.readFailed'))
    }
  }

  async function startWrite(target: NfcWriteTarget) {
    if (!dataToWrite) {
      toast.error(t('nfc.error.noDataToWrite'))
      return
    }

    try {
      await emitNFCTag(dataToWrite, { kind: payloadKind, mode: target })
      toast.success(t('nfc.success.write'))
      onClose()
    } catch (error) {
      if (error instanceof NfcCancelledError) {
        return
      }
      const reason = error instanceof Error ? error.message : 'unknown'
      toast.error(`${t('nfc.error.writeFailed')}: ${reason}`)
    }
  }

  async function handleClose() {
    await (mode === 'read' ? cancelNFCScan() : cancelNFCEmitterScan())
    onClose()
  }

  function handleWriteTargetChange(target: NfcWriteTarget) {
    if (target === writeTarget) {
      return
    }
    setWriteTarget(target)
    if (!hardwareSupported || !nfcEnabled) {
      return
    }
    void cancelNFCEmitterScan()
    void startWrite(target)
  }

  function handlePrimaryPress() {
    if (isActive) {
      void handleClose()
      return
    }
    if (mode === 'read') {
      void startRead()
    } else {
      void startWrite(activeWriteTarget)
    }
  }

  const triggerAutoStart = useEffectEvent(() => {
    if (mode === 'read') {
      void startRead()
    } else {
      void startWrite(activeWriteTarget)
    }
  })

  const stopHiddenTransfer = useEffectEvent(() => {
    void cancelNFCScan()
    void cancelNFCEmitterScan()
  })

  useEffect(() => {
    if (!visible) {
      autoStartedRef.current = false
      stopHiddenTransfer()
      return
    }
    if (autoStartedRef.current || !hardwareSupported || !nfcEnabled) {
      return
    }
    if (mode === 'write' && !dataToWrite) {
      return
    }
    autoStartedRef.current = true
    triggerAutoStart()
  }, [visible, hardwareSupported, nfcEnabled, mode, dataToWrite])

  return {
    activeProgress,
    activeWriteTarget,
    canChooseWriteTarget,
    handleClose,
    handlePrimaryPress,
    handleWriteTargetChange,
    hardwareSupported,
    isActive,
    nfcEnabled
  }
}
