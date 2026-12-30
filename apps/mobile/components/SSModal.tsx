import { Modal, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import SSVStack from '@/layouts/SSVStack'
import { t } from '@/locales'
import { Colors, Layout } from '@/styles'

import SSButton from './SSButton'
import type { SSButtonProps } from './SSButton'
import SSModalToaster from './SSModalToaster'
import SSText from './SSText'

type SSModalProps = {
  visible: boolean
  fullOpacity?: boolean
  /** Halves the side padding, for content that needs the width. */
  compact?: boolean
  closeButtonVariant?: SSButtonProps['variant']
  confirmVariant?: SSButtonProps['variant']
  confirmLoading?: boolean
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
  compact = false,
  closeButtonVariant = 'ghost',
  confirmVariant = 'gradient',
  confirmLoading = false,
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
        <View style={[styles.container, compact && styles.containerCompact]}>
          <SSVStack justifyBetween itemsCenter style={styles.innerContainer}>
            {title ? (
              <SSVStack
                gap="lg"
                itemsCenter
                widthFull
                style={styles.titledBody}
              >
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
                    variant={confirmVariant}
                    loading={confirmLoading}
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
        <SSModalToaster />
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
  containerCompact: {
    paddingHorizontal: '3%'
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
  titledBody: {
    flex: 1
  }
})

export default SSModal
