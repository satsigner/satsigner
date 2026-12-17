import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import SSLabelInput from '@/components/SSLabelInput'
import SSTagInput from '@/components/SSTagInput'
import { useAccountsStore } from '@/store/accounts'

jest.mock<Record<string, unknown>>('react-native-worklets', () => ({}))
jest.mock<Record<string, unknown>>('react-native-reanimated', () => ({
  createAnimatedComponent: (component: unknown) => component,
  useAnimatedProps: () => ({}),
  useSharedValue: (value: unknown) => ({ value }),
  withDelay: (_delay: number, value: unknown) => value,
  withTiming: (value: unknown) => value
}))

const mounted: ReturnType<typeof create>[] = []

function renderLabelInput(initialTags: string[], onTagsChange = jest.fn()) {
  let renderer: ReturnType<typeof create> | undefined
  act(() => {
    renderer = create(
      createElement(SSLabelInput, {
        initialTags,
        label: '',
        onCancel: jest.fn(),
        onTagsChange,
        onUpdateLabel: jest.fn()
      })
    )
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

  it('renders initial tags', () => {
    const { renderer } = renderLabelInput(['alpha', 'beta'])
    expect(tagInputProps(renderer).tags).toStrictEqual(['alpha', 'beta'])
  })

  it('ignores store tags', () => {
    const { renderer } = renderLabelInput(['alpha'])
    expect(tagInputProps(renderer).tags).not.toContain('storeTag')
  })

  it('reads initial tags once', () => {
    const { renderer } = renderLabelInput(['alpha'])
    act(() => {
      renderer.update(
        createElement(SSLabelInput, {
          initialTags: ['gamma'],
          label: '',
          onCancel: jest.fn(),
          onTagsChange: jest.fn(),
          onUpdateLabel: jest.fn()
        })
      )
    })
    expect(tagInputProps(renderer).tags).toStrictEqual(['alpha'])
  })

  it('reports added tag', () => {
    const { onTagsChange, renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('beta')
    })
    expect(onTagsChange).toHaveBeenCalledWith(['alpha', 'beta'])
    expect(tagInputProps(renderer).tags).toStrictEqual(['alpha', 'beta'])
  })

  it('skips known tag report', () => {
    const { onTagsChange, renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('alpha')
    })
    expect(onTagsChange).not.toHaveBeenCalled()
  })

  it('leaves store tags untouched', () => {
    const { renderer } = renderLabelInput(['alpha'])
    act(() => {
      tagInputProps(renderer).onAdd('beta')
    })
    expect(useAccountsStore.getState().tags).toStrictEqual(['storeTag'])
  })
})
