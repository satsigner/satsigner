import BottomSheet, {
  BottomSheetScrollView,
  BottomSheetView,
  useBottomSheetInternal
} from '@gorhom/bottom-sheet'
import type { BottomSheetMethods } from '@gorhom/bottom-sheet/lib/typescript/types'
import { StyleSheet, View } from 'react-native'
import type { BlurEvent, FocusEvent } from 'react-native'

import SSVStack from '@/layouts/SSVStack'
import { Colors, Layout } from '@/styles'

import SSText from './SSText'

// Sideways movement is left to the content, such as a slider.
const PAN_START_DISTANCE: [number, number] = [-10, 10]

type SSBottomSheetProps = {
  title: string
  snapPoints?: (string | number)[]
  paddingX?: boolean
  // Off for content with its own vertical gestures, such as wheel pickers,
  // so the sheet stops claiming swipes that start on the content.
  scrollable?: boolean
  children: React.ReactNode
  ref?: React.Ref<BottomSheetMethods>
  onClose?: () => void
}

// The sheet only moves above the keyboard for inputs it knows are focused.
function SSBottomSheetContent({ children }: { children: React.ReactNode }) {
  const { animatedKeyboardState } = useBottomSheetInternal()

  function trackFocusedInput({ nativeEvent: { target } }: FocusEvent) {
    animatedKeyboardState.set((state) => ({ ...state, target }))
  }

  function releaseFocusedInput({ nativeEvent: { target } }: BlurEvent) {
    if (animatedKeyboardState.get().target !== target) {
      return
    }
    animatedKeyboardState.set((state) => ({ ...state, target: undefined }))
  }

  return (
    <View onFocus={trackFocusedInput} onBlur={releaseFocusedInput}>
      {children}
    </View>
  )
}

function SSBottomSheet({
  title,
  snapPoints = ['50%'],
  paddingX = true,
  scrollable = true,
  children,
  ref,
  onClose
}: SSBottomSheetProps) {
  const contentPadding = {
    paddingHorizontal: paddingX ? Layout.mainContainer.paddingHorizontal : 0
  }
  const content = (
    <SSBottomSheetContent>
      <SSVStack>
        <SSText uppercase center>
          {title}
        </SSText>
        {children}
      </SSVStack>
    </SSBottomSheetContent>
  )

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      snapPoints={snapPoints}
      enablePanDownToClose
      enableContentPanningGesture={scrollable}
      activeOffsetY={PAN_START_DISTANCE}
      failOffsetX={PAN_START_DISTANCE}
      keyboardBlurBehavior="restore"
      onClose={onClose}
      backgroundStyle={styles.background}
      handleStyle={styles.handle}
      style={styles.bottomSheet}
    >
      {scrollable ? (
        <BottomSheetScrollView style={[styles.scrollView, contentPadding]}>
          {content}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView style={[styles.scrollView, contentPadding]}>
          {content}
        </BottomSheetView>
      )}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  background: {
    backgroundColor: Colors.gray[950]
  },
  bottomSheet: {
    borderColor: Colors.gray[500],
    borderRadius: 6,
    borderTopWidth: 1
  },
  handle: {
    display: 'none'
  },
  scrollView: {
    flex: 1,
    paddingTop: 16
  }
})

export default SSBottomSheet
