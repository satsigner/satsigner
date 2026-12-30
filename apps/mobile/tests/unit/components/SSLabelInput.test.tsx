import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import SSLabelInput from '@/components/SSLabelInput'
import SSTagInput from '@/components/SSTagInput'
import { t } from '@/locales'
import { useAccountsStore } from '@/store/accounts'

jest.mock<Record<string, unknown>>('expo-router', () => ({}))
jest.mock<Record<string, unknown>>('expo-router/react-navigation', () => ({}))
jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component,
  useAnimatedProps: () => ({}),
  useSharedValue: (value: unknown) => ({ value }),
  withDelay: (_delay: number, value: unknown) => value,
  withTiming: (value: unknown) => value
}))

const mounted: ReturnType<typeof create>[] = []

function labelInputElement(savedTags: string[], onTagsChange = jest.fn()) {
  return createElement(SSLabelInput, {
    label: '',
    onCancel: jest.fn(),
    onTagsChange,
    onUpdateLabel: jest.fn(),
    savedTags
  })
}

function renderLabelInput(savedTags: string[], onTagsChange = jest.fn()) {
  let renderer: ReturnType<typeof create> | undefined
  act(() => {
    renderer = create(labelInputElement(savedTags, onTagsChange))
  })
  if (!renderer) {
    throw new Error('render failed')
  }
  mounted.push(renderer)
  return { onTagsChange, renderer }
}

function tagInputProps(renderer: ReturnType<typeof create>) {
  return renderer.root.findByType(SSTagInput).props
}

function pressButton(renderer: ReturnType<typeof create>, label: string) {
  act(() => {
    renderer.root.findByProps({ label }).props.onPress()
  })
}

describe('label input', () => {
  beforeEach(() => {
    useAccountsStore.setState({ tags: ['storeTag'] })
  })

  afterEach(() => {
    act(() => {
      for (const renderer of mounted.splice(0)) {
        renderer.unmount()
      }
    })
  })

  it('renders saved tags', () => {
    const { renderer } = renderLabelInput(['alpha', 'beta'])
    expect(tagInputProps(renderer).tags).toStrictEqual(['alpha', 'beta'])
  })

  it('ignores store tags', () => {
    const { renderer } = renderLabelInput(['alpha'])
    expect(tagInputProps(renderer).tags).not.toContain('storeTag')
  })

  it('seeds shown tags once', () => {
    const { renderer } = renderLabelInput(['alpha'])
    act(() => {
      renderer.update(labelInputElement(['gamma']))
    })
    expect(tagInputProps(renderer).tags).toStrictEqual(['alpha'])
  })

  it('appends added tag to latest saved tags', () => {
    const { onTagsChange, renderer } = renderLabelInput(['alpha'])
    act(() => {
      renderer.update(labelInputElement(['alpha', 'gamma'], onTagsChange))
    })
    act(() => {
      tagInputProps(renderer).onAdd('beta')
    })
    pressButton(renderer, t('common.save'))
    expect(onTagsChange).toHaveBeenCalledWith(['alpha', 'gamma', 'beta'])
  })

  it('reports added tag on save', () => {
    const { onTagsChange, renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('beta')
    })
    expect(tagInputProps(renderer).tags).toStrictEqual(['alpha', 'beta'])
    expect(onTagsChange).not.toHaveBeenCalled()
    pressButton(renderer, t('common.save'))
    expect(onTagsChange).toHaveBeenCalledWith(['alpha', 'beta'])
  })

  it('drops added tag on cancel', () => {
    const { onTagsChange, renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('beta')
    })
    pressButton(renderer, t('common.cancel'))
    expect(onTagsChange).not.toHaveBeenCalled()
  })

  it('skips known tag report', () => {
    const { onTagsChange, renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('alpha')
    })
    pressButton(renderer, t('common.save'))
    expect(onTagsChange).not.toHaveBeenCalled()
  })

  it('leaves store tags untouched', () => {
    const { renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('beta')
    })
    pressButton(renderer, t('common.save'))
    expect(useAccountsStore.getState().tags).toStrictEqual(['storeTag'])
  })
})
