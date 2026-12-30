const stores = new Map<string, Map<string, string | number | boolean>>()

function getStore(id: string) {
  const existingStore = stores.get(id)
  if (existingStore) {
    return existingStore
  }
  const store = new Map<string, string | number | boolean>()
  stores.set(id, store)
  return store
}

export function createMMKV(config: { id: string }) {
  const store = getStore(config.id)

  return {
    clearAll: () => store.clear(),
    contains: (key: string) => store.has(key),
    delete: (key: string) => store.delete(key),
    getAllKeys: () => [...store.keys()],
    getBoolean: (key: string) => {
      const val = store.get(key)
      return typeof val === 'boolean' ? val : undefined
    },
    getNumber: (key: string) => {
      const val = store.get(key)
      return typeof val === 'number' ? val : undefined
    },
    getString: (key: string) => {
      const val = store.get(key)
      return typeof val === 'string' ? val : undefined
    },
    remove: (key: string) => store.delete(key),
    set: (key: string, value: string | number | boolean) =>
      store.set(key, value)
  }
}
