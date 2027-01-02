import { createElement } from 'react'
import { act, create } from 'react-test-renderer'

import SSArkBoardTimeNotice from '@/components/SSArkBoardTimeNotice'
import SSNotice from '@/components/SSNotice'
import { t } from '@/locales'

describe('boarding time notice', () => {
  it('keeps the pending notice visible without an ETA but hides the pre-board estimate', () => {
    const mounted: ReturnType<typeof create>[] = []
    act(() => {
      mounted.push(
        create(createElement(SSArkBoardTimeNotice, { pending: true }))
      )
    })
    const [renderer] = mounted
    expect(renderer.root.findByType(SSNotice).props.message).toBe(
      t('ark.board.pendingConfirmations')
    )
    act(() => renderer.update(createElement(SSArkBoardTimeNotice, {})))
    expect(renderer.toJSON()).toBeNull()
    act(() => renderer.unmount())
  })
})
