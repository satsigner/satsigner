import { useShallow } from 'zustand/react/shallow'

import { useAccountsStore } from '@/store/accounts'

export function useLabelTags() {
  const [getTags, setTags] = useAccountsStore(
    useShallow((state) => [state.getTags, state.setTags])
  )

  return { initialTags: getTags(), onTagsChange: setTags }
}
