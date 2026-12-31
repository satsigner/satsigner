import { useArkStore } from '@/store/ark'

export function useArkAccount(id: string | undefined) {
  return useArkStore((state) =>
    state.accounts.find((account) => account.id === id)
  )
}
