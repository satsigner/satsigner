import { StyleSheet, View } from 'react-native'
import { Toaster } from 'sonner-native'

import { TOAST_LAYER_Z_INDEX, toasterStyles } from '@/styles/toaster'

function SSModalToaster() {
  return (
    <View pointerEvents="box-none" style={styles.toastLayer}>
      <Toaster
        position="top-center"
        style={toasterStyles.toaster}
        theme="dark"
      />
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
