import { StyleSheet, View } from 'react-native'
import { Toaster } from 'sonner-native'

import { Colors } from '@/styles'

const TOAST_LAYER_Z_INDEX = 999_999

export const TOASTER_STYLE = {
  backgroundColor: Colors.gray[950],
  borderColor: Colors.gray[800],
  borderRadius: 8,
  borderWidth: 1,
  zIndex: TOAST_LAYER_Z_INDEX
} as const

function SSModalToaster() {
  return (
    <View pointerEvents="box-none" style={styles.toastLayer}>
      <Toaster position="top-center" style={TOASTER_STYLE} theme="dark" />
    </View>
  )
}

const styles = StyleSheet.create({
  toastLayer: {
    elevation: TOAST_LAYER_Z_INDEX,
    inset: 0,
    position: 'absolute',
    zIndex: TOAST_LAYER_Z_INDEX
  }
})

export default SSModalToaster
