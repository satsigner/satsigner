import { StyleSheet } from 'react-native'

import { Colors } from '@/styles'

export const TOAST_LAYER_Z_INDEX = 999_999

export const toasterStyles = StyleSheet.create({
  toaster: {
    backgroundColor: Colors.gray[950],
    borderColor: Colors.gray[800],
    borderRadius: 8,
    borderWidth: 1,
    zIndex: TOAST_LAYER_Z_INDEX
  }
})
