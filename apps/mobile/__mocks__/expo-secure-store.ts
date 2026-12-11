const store: Record<string, string> = {}

export const __store = store

export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 6

export const getItemAsync = jest.fn((key: string) =>
  Promise.resolve(store[key] ?? null)
)
export const setItemAsync = jest.fn(
  (key: string, value: string, _options?: unknown) => {
    store[key] = value
    return Promise.resolve()
  }
)
export const deleteItemAsync = jest.fn((key: string) => {
  delete store[key]
  return Promise.resolve()
})
export const getItem = jest.fn((key: string) => store[key] ?? null)
export const setItem = jest.fn(
  (key: string, value: string, _options?: unknown) => {
    store[key] = value
  }
)
