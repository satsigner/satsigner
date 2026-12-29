import { LinearGradient } from 'expo-linear-gradient'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import type { StyleProp, TextStyle, ViewStyle, ViewProps } from 'react-native'

import { Colors, Sizes } from '@/styles'
import { isSizedByContent } from '@/utils/buttonLayout'

import { SSIconChevronDown } from './icons'
import SSBackgroundGradient from './SSBackgroundGradient'
import SSPressable from './SSPressable'
import SSText from './SSText'
import type { SSTextProps } from './SSText'

const TOP_LIGHT_PEAK = 0.04
const TOP_LIGHT_TAIL = 0.03
const TOP_EDGE_EDGE = 0.07
const TOP_EDGE_PEAK = 0.12
const STACK_LIGHT_FALLOFF = 0.78

function whiteAlpha(alpha: number) {
  return `rgba(255,255,255,${alpha.toFixed(3)})`
}

function stackLightScale(
  verticalIndex: number | undefined,
  totalButtonsVertical: number | undefined
) {
  if (
    verticalIndex === undefined ||
    totalButtonsVertical === undefined ||
    totalButtonsVertical <= 1
  ) {
    return 1
  }
  return 1 - (verticalIndex / (totalButtonsVertical - 1)) * STACK_LIGHT_FALLOFF
}

export type SSButtonProps = {
  label?: string
  icon?: React.ReactNode
  variant?:
    | 'default'
    | 'secondary'
    | 'outline'
    | 'ghost'
    | 'subtle'
    | 'gradient'
    | 'elevated'
    | 'danger'
  loading?: boolean
  withSelect?: boolean
  uppercase?: boolean
  /** Shrinks a label that is too long for the button instead of cutting it. */
  shrinkLabelToFit?: boolean
  gradientType?: 'default' | 'special'
  textStyle?: StyleProp<TextStyle>
  horizontalIndex?: number
  totalButtons?: number
  verticalIndex?: number
  totalButtonsVertical?: number
} & React.ComponentPropsWithoutRef<typeof SSPressable>

function SSButton({
  label = '',
  icon,
  variant = 'default',
  loading,
  withSelect,
  uppercase = true,
  shrinkLabelToFit = false,
  gradientType = 'default',
  textStyle,
  disabled,
  style,
  horizontalIndex,
  totalButtons,
  verticalIndex,
  totalButtonsVertical,
  ...props
}: SSButtonProps) {
  const buttonStyle = [
    styles.buttonBase,
    disabled ? styles.disabled : null,
    getButtonVariantStyle(variant, withSelect),
    style
  ]

  const textStyles = [getTextVariantStyle(variant), textStyle]

  // The absolute label layer adds no size, so a button whose style leaves its
  // size to the content keeps the label in the layout flow instead.
  const labelLayerStyle = isSizedByContent(buttonStyle)
    ? styles.labelInFlow
    : styles.labelLayer

  const activityIndicatorColor =
    variant === 'secondary'
      ? styles.activityIndicatorDark.color
      : styles.activityIndicatorLight.color

  const showLinearGradient =
    variant === 'elevated' ||
    (variant === 'gradient' && gradientType === 'special')
  const showDefaultGradient =
    variant === 'gradient' && gradientType === 'default'
  const showTopLight =
    variant === 'default' ||
    variant === 'subtle' ||
    variant === 'outline' ||
    variant === 'gradient' ||
    variant === 'danger'
  const lightScale = stackLightScale(verticalIndex, totalButtonsVertical)

  const decorationPointerEvents: ViewProps['pointerEvents'] = 'none'

  return (
    <SSPressable
      key={disabled || loading ? 'disabled' : 'enabled'}
      style={buttonStyle}
      activeOpacity={0.6}
      disabled={disabled || loading}
      {...props}
    >
      {showLinearGradient && (
        <LinearGradient
          pointerEvents={decorationPointerEvents}
          style={styles.buttonGradient}
          colors={['#212121', '#1C1C1C']}
          end={{ x: 0, y: 1 }}
          start={{ x: 0, y: 0 }}
        />
      )}
      {variant === 'elevated' && (
        <>
          <LinearGradient
            pointerEvents={decorationPointerEvents}
            style={[styles.glassBorder, styles.glassBorderTop]}
            colors={[
              'rgba(255,255,255,0.08)',
              'rgba(255,255,255,0.22)',
              'rgba(255,255,255,0.05)'
            ]}
            locations={[0, 0.35, 1]}
            start={{
              x:
                horizontalIndex !== undefined && totalButtons !== undefined
                  ? -horizontalIndex
                  : 0,
              y: 0
            }}
            end={{
              x:
                horizontalIndex !== undefined && totalButtons !== undefined
                  ? totalButtons - horizontalIndex
                  : 1,
              y: 0
            }}
          />
          <LinearGradient
            pointerEvents={decorationPointerEvents}
            style={[styles.glassBorder, styles.glassBorderBottom]}
            colors={['rgba(0,0,0,0.0)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          />
          <LinearGradient
            pointerEvents={decorationPointerEvents}
            style={[styles.glassBorder, styles.glassBorderLeft]}
            colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.04)']}
            start={{
              x: 0,
              y:
                verticalIndex !== undefined &&
                totalButtonsVertical !== undefined
                  ? -verticalIndex
                  : 0
            }}
            end={{
              x: 0,
              y:
                verticalIndex !== undefined &&
                totalButtonsVertical !== undefined
                  ? totalButtonsVertical - verticalIndex
                  : 1
            }}
          />
          <LinearGradient
            pointerEvents={decorationPointerEvents}
            style={[styles.glassBorder, styles.glassBorderRight]}
            colors={['rgba(255,255,255,0.1)', 'rgba(255,255,255,0.02)']}
            start={{
              x: 0,
              y:
                verticalIndex !== undefined &&
                totalButtonsVertical !== undefined
                  ? -verticalIndex
                  : 0
            }}
            end={{
              x: 0,
              y:
                verticalIndex !== undefined &&
                totalButtonsVertical !== undefined
                  ? totalButtonsVertical - verticalIndex
                  : 1
            }}
          />
        </>
      )}
      {showDefaultGradient && (
        <SSBackgroundGradient style={styles.buttonGradient} />
      )}
      {showTopLight && (
        <>
          <LinearGradient
            pointerEvents={decorationPointerEvents}
            style={styles.buttonGradient}
            colors={[
              whiteAlpha(TOP_LIGHT_PEAK * lightScale),
              whiteAlpha(TOP_LIGHT_TAIL * lightScale)
            ]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
          />
          <LinearGradient
            pointerEvents={decorationPointerEvents}
            style={[styles.glassBorder, styles.glassBorderTop]}
            colors={[
              whiteAlpha(TOP_EDGE_EDGE * lightScale),
              whiteAlpha(TOP_EDGE_PEAK * lightScale),
              whiteAlpha(TOP_EDGE_EDGE * lightScale)
            ]}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          />
        </>
      )}
      {!loading ? (
        icon ? (
          <View pointerEvents="none" style={labelLayerStyle}>
            {icon}
          </View>
        ) : (
          <View pointerEvents="none" style={labelLayerStyle}>
            <SSText
              adjustsFontSizeToFit={shrinkLabelToFit}
              center
              color={getLabelColor(variant)}
              ellipsizeMode="tail"
              numberOfLines={1}
              style={[styles.buttonLabelSingleLine, textStyles]}
              uppercase={uppercase}
            >
              {typeof label === 'string' ? label.replaceAll('\n', ' ') : label}
            </SSText>
          </View>
        )
      ) : (
        <View pointerEvents="none" style={labelLayerStyle}>
          <ActivityIndicator color={activityIndicatorColor} />
        </View>
      )}
      {withSelect && (
        <View
          style={{
            position: 'absolute',
            right: 15,
            top: 28,
            zIndex: 3
          }}
        >
          <SSIconChevronDown height={5} width={11.6} />
        </View>
      )}
    </SSPressable>
  )
}

function getButtonVariantStyle(
  variant: SSButtonProps['variant'],
  withSelect?: boolean
): StyleProp<ViewStyle> {
  if (variant === 'secondary') {
    return styles.buttonSecondary
  }
  if (variant === 'outline') {
    return styles.buttonSubtle
  }
  if (variant === 'ghost') {
    return styles.buttonGhost
  }
  if (variant === 'subtle') {
    return styles.buttonSubtle
  }
  if (variant === 'danger') {
    return styles.buttonDanger
  }
  if (variant === 'elevated') {
    return styles.buttonDefault
  }
  if (variant === 'default' && withSelect) {
    return styles.buttonWithSelect
  }
  return styles.buttonDefault
}

function getTextVariantStyle(variant: SSButtonProps['variant']) {
  if (variant === 'secondary') {
    return styles.textSecondary
  }
  if (variant === 'ghost') {
    return styles.textGhost
  }
  if (variant === 'subtle') {
    return styles.textSubtle
  }
  return styles.textDefault
}

function getLabelColor(
  variant: SSButtonProps['variant']
): SSTextProps['color'] {
  if (variant === 'secondary') {
    return 'black'
  }
  if (variant === 'ghost') {
    return 'muted'
  }
  return 'white'
}

const styles = StyleSheet.create({
  activityIndicatorDark: {
    color: Colors.black
  },
  activityIndicatorLight: {
    color: Colors.white
  },
  buttonBase: {
    alignItems: 'center',
    borderRadius: Sizes.button.borderRadius,
    flexDirection: 'row',
    height: Sizes.button.height,
    justifyContent: 'center',
    overflow: 'hidden',
    width: '100%'
  },
  buttonDanger: {
    backgroundColor: Colors.error
  },
  buttonDefault: {
    backgroundColor: Colors.gray[600]
  },
  buttonGhost: {
    backgroundColor: Colors.transparent
  },
  buttonGradient: {
    alignItems: 'center',
    borderRadius: Sizes.button.borderRadius,
    bottom: 0,
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  buttonLabelSingleLine: {
    flexShrink: 1,
    maxWidth: '100%',
    paddingHorizontal: 12
  },
  buttonSecondary: {
    backgroundColor: Colors.white
  },
  buttonSubtle: {
    backgroundColor: Colors.gray[900]
  },
  buttonWithSelect: {
    backgroundColor: Colors.gray[850]
  },
  disabled: {
    opacity: 0.3
  },
  glassBorder: {
    position: 'absolute'
  },
  glassBorderBottom: {
    bottom: 0,
    height: 1,
    left: 0,
    right: 0
  },
  glassBorderLeft: {
    bottom: 0,
    left: 0,
    top: 0,
    width: 1
  },
  glassBorderRight: {
    bottom: 0,
    right: 0,
    top: 0,
    width: 1
  },
  glassBorderTop: {
    height: 1,
    left: 0,
    right: 0,
    top: 0
  },
  labelInFlow: {
    alignItems: 'center',
    flexShrink: 1,
    justifyContent: 'center',
    maxWidth: '100%',
    zIndex: 2
  },
  labelLayer: {
    alignItems: 'center',
    inset: 0,
    justifyContent: 'center',
    position: 'absolute',
    zIndex: 2
  },
  textDefault: {
    color: Colors.white,
    letterSpacing: 1
  },
  textGhost: {
    color: Colors.gray[200],
    letterSpacing: 1
  },
  textSecondary: {
    color: Colors.black,
    letterSpacing: 1
  },
  textSubtle: {
    color: Colors.gray[75],
    letterSpacing: 1
  }
})

export default SSButton
