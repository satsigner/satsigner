import {
  Circle,
  Group,
  Paint,
  Paragraph,
  Skia,
  TextAlign
} from '@shopify/react-native-skia'
import type { SkTypefaceFontProvider } from '@shopify/react-native-skia'
import { useEffect, useMemo } from 'react'
import {
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming
} from 'react-native-reanimated'
import type { SharedValue } from 'react-native-reanimated'

import { PRIVACY_MASK } from '@/constants/privacy'
import { t } from '@/locales'
import { Colors, Typography } from '@/styles'
import type { Utxo } from '@/types/models/Utxo'
import { formatAddress } from '@/utils/format'
import { normalizeUtxoLabelForDisplay } from '@/utils/parse'

type SSBubbleProps = {
  utxo: Utxo
  x: number
  y: number
  radius: number
  selected: boolean
  isZoomedIn: Readonly<SharedValue<boolean>>
  customFontManager: SkTypefaceFontProvider | null
  scale: Readonly<SharedValue<number>>
  animationDelay?: number
  dimmed?: boolean
  privacyMode?: boolean
}

function SSBubble({
  utxo,
  x,
  y,
  radius,
  selected,
  isZoomedIn,
  customFontManager,
  scale,
  animationDelay = 0,
  dimmed = false,
  privacyMode = false
}: SSBubbleProps) {
  const opacity = useSharedValue(0)
  const dimmedOpacity = useSharedValue(dimmed ? 0.3 : 1)

  useEffect(() => {
    opacity.set(
      withDelay(
        animationDelay,
        withSequence(
          withTiming(0, { duration: 0 }),
          withTiming(1, { duration: 250 })
        )
      )
    )
  }, [animationDelay, opacity])

  useEffect(() => {
    dimmedOpacity.set(withTiming(dimmed ? 0.3 : 1, { duration: 250 }))
  }, [dimmed, dimmedOpacity])

  const backgroundColor = useDerivedValue(() => {
    if (selected) {
      return Colors.white
    }
    if (isZoomedIn?.value) {
      return Colors.gray[300]
    }
    return Colors.gray[400]
  }, [isZoomedIn, selected])

  const descriptionOpacity = useDerivedValue(() => {
    const zoomedRadius = scale.value * radius
    return withTiming(scale.value <= 0.3 || zoomedRadius <= 25 ? 0 : 1)
  }, [scale, radius])

  const dateAddressOpacity = useDerivedValue(() => {
    const zoomedRadius = scale.value * radius
    return withTiming(scale.value <= 1 || zoomedRadius <= 100 ? 0 : 1)
  }, [scale, radius])

  const finalOpacity = useDerivedValue(
    () => opacity.value * dimmedOpacity.value,
    [opacity, dimmedOpacity]
  )

  const fontSize = radius / 6
  const satsFontSize = fontSize / 1.5
  const descriptionFontSize = fontSize / 2.5

  const label = normalizeUtxoLabelForDisplay(utxo.label || '')
  const labelText = privacyMode ? PRIVACY_MASK : formatAddress(label)
  const addressText = privacyMode
    ? PRIVACY_MASK
    : formatAddress(utxo.addressTo || '')

  const mainParagraph = useMemo(() => {
    if (!customFontManager) {
      return null
    }

    const textStyle = {
      color: Skia.Color('black'),
      fontFamilies: [Typography.geistSkiaFamily],
      fontSize,
      fontStyle: {
        weight: selected ? 400 : 300
      }
    }
    const para = Skia.ParagraphBuilder.Make(
      {
        maxLines: 1,
        textAlign: TextAlign.Center
      },
      customFontManager
    )
      .pushStyle(textStyle)
      .addText(privacyMode ? PRIVACY_MASK : utxo.value.toLocaleString())
      .pushStyle({
        ...textStyle,
        color: Skia.Color(Colors.gray[600]),
        fontSize: satsFontSize
      })
      .addText(` ${t('bitcoin.sats').toLowerCase()}`)
      .pop()
      .build()
    para.layout(200)
    return para
  }, [
    customFontManager,
    selected,
    utxo.value,
    fontSize,
    satsFontSize,
    privacyMode
  ])

  const mainX = x - 200 / 2
  const mainTextheight = mainParagraph?.getHeight() || 0
  const mainY = y - (mainTextheight / 2 || 0)

  const dateText = utxo.timestamp
    ? new Date(utxo.timestamp).toLocaleDateString('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      })
    : ''
  const dateY = useMemo(() => {
    if (radius > 10) {
      return mainY - radius / 8
    }
    if (radius > 5) {
      return mainY - radius / 12
    }
    return mainY - radius / 4
  }, [radius, mainY])

  const dateX = x - 100 / 2
  const dateParagraph = useMemo(() => {
    if (!customFontManager || !dateText) {
      return null
    }

    const textStyle = {
      color: Skia.Color(Colors.gray[700]),
      fontFamilies: [Typography.geistSkiaFamily],
      fontSize: descriptionFontSize,
      fontStyle: {
        weight: 400
      }
    }
    const para = Skia.ParagraphBuilder.Make(
      {
        maxLines: 1,
        textAlign: TextAlign.Center
      },
      customFontManager
    )
      .pushStyle(textStyle)
      .addText(`${dateText}`)
      .pop()
      .build()
    para.layout(100)
    return para
  }, [customFontManager, descriptionFontSize, dateText])

  const memoY = useMemo(() => {
    // spacing based on radius because Skia is not consistent for now
    if (radius > 10) {
      return mainY + radius / 4
    }
    if (radius > 5) {
      return mainY + radius / 3.2
    }
    return mainY + radius / 7
  }, [radius, mainY])
  const memoX = x - 150 / 2
  const memoParagraph = useMemo(() => {
    if (!customFontManager || !label) {
      return null
    }

    const textStyle = {
      color: Skia.Color('black'),
      fontFamilies: [Typography.geistSkiaFamily],
      fontSize: descriptionFontSize,
      fontStyle: {
        weight: 400
      }
    }
    const para = Skia.ParagraphBuilder.Make(
      {
        maxLines: 1,
        textAlign: TextAlign.Center
      },
      customFontManager
    )
      .pushStyle({
        ...textStyle,
        color: Skia.Color(Colors.gray[500])
      })
      .addText(`${t('common.label').toLowerCase()}`)
      .pushStyle({
        ...textStyle,
        fontStyle: {
          weight: 500
        }
      })
      .addText(`  ${labelText}`)
      .pop()
      .build()
    para.layout(150)
    return para
  }, [customFontManager, label, labelText, descriptionFontSize])

  const fromY = useMemo(() => {
    if (!label) {
      return memoY
    }
    // spacing based on radius because Skia is not consistent for now
    if (radius > 10) {
      return mainY + radius / 2.5
    }
    if (radius > 5) {
      return mainY + radius / 2.2
    }
    return mainY + radius / 3.5
  }, [radius, mainY, memoY, label])

  const fromParagraph = useMemo(() => {
    if (!customFontManager || !utxo.addressTo) {
      return null
    }

    const textStyle = {
      color: Skia.Color('black'),
      fontFamilies: [Typography.geistSkiaFamily],
      fontSize: descriptionFontSize,
      fontStyle: {
        weight: 400
      }
    }
    const para = Skia.ParagraphBuilder.Make(
      {
        maxLines: 1,
        textAlign: TextAlign.Center
      },
      customFontManager
    )
      .pushStyle({
        ...textStyle,
        color: Skia.Color(Colors.gray[500])
      })
      .addText(`${t('common.from').toLowerCase()}`)
      .pushStyle({
        ...textStyle,
        fontStyle: {
          weight: 500
        }
      })
      .addText(`  ${addressText}`)
      .pop()
      .build()
    para.layout(150)
    return para
  }, [customFontManager, utxo.addressTo, addressText, descriptionFontSize])

  if (!customFontManager) {
    return null
  }

  return (
    <Group layer={<Paint opacity={finalOpacity} />}>
      <Circle
        cx={x}
        cy={y}
        r={radius}
        color={backgroundColor}
        style="fill"
        antiAlias
      />
      <Group>
        {dateParagraph ? (
          <Group layer={<Paint opacity={dateAddressOpacity} />}>
            <Paragraph
              paragraph={dateParagraph}
              x={dateX}
              y={dateY}
              width={100}
            />
          </Group>
        ) : null}
        <Paragraph paragraph={mainParagraph} x={mainX} y={mainY} width={200} />
        {memoParagraph ? (
          <Group layer={<Paint opacity={descriptionOpacity} />}>
            <Paragraph
              paragraph={memoParagraph}
              x={memoX}
              y={memoY}
              width={150}
            />
          </Group>
        ) : null}
        {fromParagraph ? (
          <Group layer={<Paint opacity={dateAddressOpacity} />}>
            <Paragraph
              paragraph={fromParagraph}
              x={memoX}
              y={fromY}
              width={150}
            />
          </Group>
        ) : null}
      </Group>
    </Group>
  )
}

export default SSBubble
