import { shouldSaveReceiveLabel } from '@/utils/receiveAddressLabel'

describe('shouldSaveReceiveLabel', () => {
  it('saves a typed label', () => {
    expect(shouldSaveReceiveLabel('rent', '')).toBe(true)
  })

  it('saves an empty label to clear one saved earlier', () => {
    expect(shouldSaveReceiveLabel('', 'qarecv')).toBe(true)
  })

  it('does not store an empty label on an unlabeled address', () => {
    expect(shouldSaveReceiveLabel('', '')).toBe(false)
  })
})
