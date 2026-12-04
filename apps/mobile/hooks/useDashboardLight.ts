import { createContext, use, useRef, useState } from 'react'
import type { ComponentRef, RefObject } from 'react'
import type { LayoutChangeEvent, View } from 'react-native'

import { isSameFrame } from '@/utils/dashboardLight'
import type { LightField, LightFrame } from '@/utils/dashboardLight'

type ViewHandle = ComponentRef<typeof View>

type DashboardLightFieldContext = {
  fieldRef: RefObject<ViewHandle | null>
  size: LightField | null
  // Surfaces re-measure when the field reflows, since a card can move inside
  // the grid without its own layout changing.
  subscribe: (listener: () => void) => () => void
}

export const DashboardLightContext =
  createContext<DashboardLightFieldContext | null>(null)

export function useDashboardLightField() {
  const fieldRef = useRef<ViewHandle | null>(null)
  const listeners = useRef(new Set<() => void>())
  const [size, setSize] = useState<LightField | null>(null)

  function subscribe(listener: () => void) {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout
    setSize((previous) =>
      previous?.width === width && previous.height === height
        ? previous
        : { height, width }
    )
    for (const listener of listeners.current) {
      listener()
    }
  }

  return {
    context: { fieldRef, size, subscribe },
    fieldRef,
    onLayout
  }
}

export function useDashboardLightFrame() {
  const field = use(DashboardLightContext)
  const nodeRef = useRef<ViewHandle | null>(null)
  const [frame, setFrame] = useState<LightFrame | null>(null)

  function measure() {
    const node = nodeRef.current
    const fieldNode = field?.fieldRef.current
    if (!node || !fieldNode) {
      return
    }
    node.measureLayout(fieldNode, (x, y, width, height) => {
      const next = { height, width, x, y }
      setFrame((previous) => (isSameFrame(previous, next) ? previous : next))
    })
  }

  function ref(node: ViewHandle | null) {
    nodeRef.current = node
    if (!node || !field) {
      return
    }
    measure()
    const unsubscribe = field.subscribe(measure)
    return () => {
      unsubscribe()
      nodeRef.current = null
    }
  }

  return {
    field: field?.size ?? null,
    frame,
    onLayout: measure,
    ref
  }
}
