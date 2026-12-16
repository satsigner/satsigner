import { useShallow } from 'zustand/react/shallow'

import { useAccountsStore } from '@/store/accounts'

/** Saved label tags, as `SSLabelInput` props. */
export function useLabelTags() {
  const [getTags, setTags] = useAccountsStore(
    useShallow((state) => [state.getTags, state.setTags])
  )

  return { initialTags: getTags(), onTagsChange: setTags }
}
