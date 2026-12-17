import { useShallow } from 'zustand/react/shallow'

import { useAccountsStore } from '@/store/accounts'

export function useLabelTags() {
  return useAccountsStore(
    useShallow((state) => ({
      initialTags: state.tags,
      onTagsChange: state.setTags
    }))
  )
}
