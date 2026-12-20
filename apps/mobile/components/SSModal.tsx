import { Modal, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Toaster } from 'sonner-native'

import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Layout } from '@/styles'

import SSButton from './SSButton'
import type { SSButtonProps } from './SSButton'
import SSText from './SSText'

const TOAST_LAYER_Z_INDEX = 999_999

type SSModalProps = {
  visible: boolean
  fullOpacity?: boolean
  closeButtonVariant?: SSButtonProps['variant']
  label?: string
  showLabel?: boolean
  /** Whether Android back closes the modal through `onClose`. */
  dismissible?: boolean
  title?: string
  confirmLabel?: string
  onConfirm?: () => void
  onClose(): void
  children: React.ReactNode
}

function SSModal({
  visible,
  fullOpacity = false,
  closeButtonVariant = 'ghost',
  label = t('common.cancel'),
  showLabel = true,
  dismissible = true,
  title,
  confirmLabel = t('common.confirm'),
  onConfirm,
  onClose,
  children
}: SSModalProps) {
  const insets = useSafeAreaInsets()
  const showCancel = showLabel && Boolean(label)
  const showFooter = showCancel || Boolean(onConfirm)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={dismissible ? onClose : undefined}
    >
      <View
        style={[
          styles.safeArea,
          fullOpacity ? styles.containerFullOpacity : styles.containerBase,
          { paddingBottom: insets.bottom, paddingTop: insets.top }
        ]}
      >
        <View style={styles.container}>
          <SSVStack justifyBetween itemsCenter style={styles.innerContainer}>
            {title ? (
              <SSVStack gap="lg" itemsCenter widthFull>
                <SSText center uppercase style={styles.title}>
                  {title}
                </SSText>
                {children}
              </SSVStack>
            ) : (
              children
            )}
            {showFooter ? (
              <SSVStack gap="sm" widthFull>
                {onConfirm ? (
                  <SSButton
                    label={confirmLabel}
                    variant="gradient"
                    onPress={onConfirm}
                  />
                ) : null}
                {showCancel ? (
                  <SSButton
                    label={label}
                    variant={closeButtonVariant}
                    onPress={onClose}
                  />
                ) : null}
              </SSVStack>
            ) : null}
          </SSVStack>
        </View>
        <View pointerEvents="box-none" style={styles.toastLayer}>
          <Toaster position="top-center" style={styles.toaster} theme="dark" />
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: Layout.mainContainer.paddingHorizontal,
    paddingTop: Layout.mainContainer.paddingTop
  },
  containerBase: {
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    zIndex: 1000
  },
  containerFullOpacity: {
    backgroundColor: Colors.gray[950],
    zIndex: 1000
  },
  innerContainer: {
    paddingVertical: 16
  },
  safeArea: {
    flex: 1
  },
  title: {
    color: Colors.gray[100],
    letterSpacing: 1
  },
  toastLayer: {
    elevation: TOAST_LAYER_Z_INDEX,
    inset: 0,
    position: 'absolute',
    zIndex: TOAST_LAYER_Z_INDEX
  },
  toaster: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[800],
    borderRadius: 8,
    borderWidth: 1,
    zIndex: TOAST_LAYER_Z_INDEX
  }
})

export default SSModal
