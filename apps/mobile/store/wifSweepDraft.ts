import { create } from 'zustand'

type WifSweepDraftState = {
  rawKey: string | null
  destinationAccountId: string | null
}

type WifSweepDraftActions = {
  setDraft: (draft: { rawKey: string; destinationAccountId?: string }) => void
  clearDraft: () => void
}

// Ephemeral in-memory handoff for scanned/pasted WIF or BIP38 keys so private
// key material is never placed in navigation URLs or persisted to disk.
export const useWifSweepDraftStore = create<
  WifSweepDraftState & WifSweepDraftActions
>()((set) => ({
  clearDraft: () => set({ destinationAccountId: null, rawKey: null }),
  destinationAccountId: null,
  rawKey: null,
  setDraft: ({ rawKey, destinationAccountId }) =>
    set({
      destinationAccountId: destinationAccountId ?? null,
      rawKey
    })
}))
