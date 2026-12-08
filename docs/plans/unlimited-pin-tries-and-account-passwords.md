# Plan: Unlimited PIN Tries Option + Password-Protected Accounts

**Status**: implemented on `feat/account-passwords` (see "Implementation notes")
**Date**: 2026-11-24
**Scope**: `apps/mobile`

> Assumption: "unlimited pins" means **unlimited PIN attempts**, so a wrong
> PIN never wipes the wallet. If it means something else, such as PINs longer
> than 8 digits, part A needs a rewrite.

---

## 0. Where things stand

| Area                  | Where                                                                                                          | Notes                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Tries limit           | `store/auth.ts` (`pinTries`, `pinMaxTries`), `config/auth.ts` (3–10, default 5)                                | Persisted in MMKV, migrate version 1                                 |
| Tries logic           | `utils/pinAttempts.ts` (`toPinAttempts`, `clampPinTries`)                                                      | `'counting' \| 'exhausted'`                                          |
| Wipe on exhaustion    | `hooks/usePinAuth.ts`, `app/setPin.tsx` (`verifyCurrentPin`), `utils/secureWipe.ts#secureWipeAfterMaxPinTries` |                                                                      |
| Feedback              | `hooks/usePinTriesFeedback.ts`                                                                                 | Shows the "keys will be erased" warning                              |
| Settings UI           | `settings/security.tsx`                                                                                        | Slider for max tries                                                 |
| Dev reset             | `settings/developer.tsx:354`                                                                                   | Resets `pinMaxTries`                                                 |
| Secret encryption     | `utils/decryption.ts`, `storage/encrypted.ts`                                                                  | AES-CBC keyed by the PIN digest (Argon2id, then scrypt, then PBKDF2) |
| Re-key on PIN change  | `utils/pinRekey.ts`                                                                                            | Relies on **every PIN-bound plaintext being JSON**                   |
| Wallet load at unlock | `utils/accountWallets.ts#loadAccountWallets` → `api/bdk.ts#getWalletData`                                      | Builds **private-descriptor** BDK wallets from the mnemonic or WIF   |
| Signing               | `api/bdk.ts#signTransaction` (`wallet.sign`), `utils/psbt.ts#signPSBTWithSeed` (multisig cosigner)             | The SDK also exposes `wallet.signWithDescriptors(psbt, descs)`       |

---

## A. Option for unlimited PIN tries

### A1. Model

- Add `pinTriesPolicy: 'wipe' | 'unlimited'` to `AuthState`, with default `'wipe'`. A separate field is better than a sentinel `pinMaxTries` such as `0` or `Infinity`, because a sentinel number leaks into every comparison.
- Bump `AUTH_PERSIST_VERSION` to 2. The migration sets `pinTriesPolicy: 'wipe'` for existing installs.
- Extend `PinAttempts` with `{ status: 'unlimited'; failed: number }`. `toPinAttempts(failed, maxTries, policy)` becomes the single place that knows about the policy.

### A2. Brute-force mitigation (required)

With no wipe, a 4-digit PIN can be enumerated through the UI. Add an escalating lockout:

- New `utils/pinLockout.ts` (pure): `getLockoutSeconds(failed)` returns 0 for the first N failures, then grows exponentially up to a cap (for example 30 s, 1 m, 5 m, 15 m, 1 h, then 1 h every time). The constants go in `config/auth.ts`.
- Persist `pinLockedUntil` (epoch ms) in the auth store. Also store the device boot or uptime reading if it is cheap to get. Otherwise, document that changing the clock can bypass the delay, which is the same trust level as the MMKV `pinTries` counter today.
- The pad stays disabled with a countdown while locked. `usePinTriesFeedback` shows "Try again in X" instead of the erase warning.
- The lockout also applies under the `'wipe'` policy. That is optional, but it means one code path for both policies.

### A3. Touch points

- `hooks/usePinAuth.ts`: `isPinAttemptsExhausted` and `handleFailedAttempt` branch on policy, and `'unlimited'` never calls `wipeAfterMaxTries`.
- `app/setPin.tsx#verifyCurrentPin`: same change.
- `hooks/usePinTriesFeedback.ts`: no erase warning under `'unlimited'`.
- `store/auth.ts`: `incrementPinTries` returns `Infinity`, or better a `PinAttempts` value instead of a bare number, so callers stop doing arithmetic.
- `settings/security.tsx`: add an "Erase wallet after failed PINs" checkbox. When it is unchecked, hide the slider.
- `settings/developer.tsx`: the reset also resets the policy and `pinLockedUntil`.
- `locales/*.json`: new strings.

### A4. Security rules

- Switching to `'unlimited'` lowers security, so it **requires re-entering the PIN** through the existing `SSPinAuth` prompt, not just Save. Switching back to `'wipe'` needs no PIN.
- Show a warning that the device keystore can still be brute-forced offline. This setting only changes in-app behavior.
- The duress PIN is unaffected.
- No minimum PIN length change. The pad already shows the length, and the lockout does the work: with the schedule above, trying all 10,000 four-digit PINs takes over a year.

### A5. Tests

- `pinAttempts.test.ts`: `'unlimited'` never reports exhausted.
- `pinLockout.test.ts`: the schedule, the cap, and that the clock moving backwards never shortens the lock.
- `usePinAuth.test.ts`: no wipe after more than `maxTries` failures under `'unlimited'`, and the lockout blocks verification.
- `auth.test.ts`: the version 1 to version 2 migration.

---

## B. Password-protected accounts

### B1. Goal

An optional password per Bitcoin account. While it is set:

- The **private material** (mnemonic, BIP39 passphrase, WIF private key) is encrypted under a key derived from the password, on top of the PIN layer.
- The app still unlocks, syncs, shows balances and generates addresses with the PIN alone, working watch-only from public descriptors.
- **Signing, seed or descriptor export, viewing private keys, and deriving Ark from the seed** all ask for the password.

Ecash, Ark and nostr identity secrets are **out of scope for v1**. They come later, in a separate PR, on the same envelope and adapter.

### B2. Crypto design: an inner envelope inside the PIN layer

```
storage = AES-CBC_pinDigest( JSON(StoredSecret) )            ← unchanged outer layer
StoredSecret = {
  extendedPublicKey?, externalDescriptor?, internalDescriptor?, fingerprint?,   // public, PIN only
  locked?: {                                                                    // present iff password set
    v: 1,
    kdf: "argon2id:m=..,t=..,p=..",     // reuse serializeKdf/parseKdf from utils/pinKdf.ts
    salt: hex(16+),                     // per account, random
    iv: hex(12), tag: hex(16),
    ct: AES-256-GCM_pwKey( JSON({ mnemonic?, passphrase?, privateKey?, privateKeyCompressed? }) )
  }
}
```

Why this shape:

- **PIN change keeps working unchanged.** `pinRekey` only sees JSON plaintext and re-wraps it. The inner envelope is opaque to it.
- **GCM authenticates the inner layer.** A wrong password fails the tag check and never yields garbage.
- **Public fields stay PIN-only**, so `loadAccountWallets`, sync, receive addresses, `getPublicDescriptorsForAccount` and nostr common keys keep working without the password.
- **KDF**: the strongest available from `getBestAvailableKdf()`, with the config persisted per envelope (same pattern as the PIN). Expose a `deriveKey(password, salt, config)` from `utils/pinKdf.ts` or a new shared `utils/kdf.ts` instead of duplicating code.
- **Normalize** the password with `NFKC` before deriving.
- **Password rules** (`utils/accountPasswordRules.ts`, pure, with constants in `config/auth.ts`):
  - 8 to 128 characters.
  - At least one lowercase letter, one uppercase letter, one digit and one symbol.
  - Not in a short bundled list of common passwords.
  - Entered twice when set or changed.
  - The validator returns which rules fail, so the form can list them as the user types.

### B3. Types (`types/models/Account.ts`)

- `LockedSecretEnvelopeSchema` (zod) and `SecretSchema.extend({ locked: LockedSecretEnvelopeSchema.optional() })`.
- `PrivateSecretSchema = SecretSchema.pick({ mnemonic, passphrase, privateKey, privateKeyCompressed })`.
- Add `passwordProtected: boolean` to `AccountSchema`, stored in a `password_protected INTEGER NOT NULL DEFAULT 0` column (migration in `db/schema.ts`, mapper in `db/mappers.ts`). The list badge needs it without decrypting anything.
- The flag is written in the same journaled step as the envelope (B4). On unlock, if the flag and the stored secret disagree, the secret wins and the flag is corrected.
- Badge: a lock icon on the account card in `signer/bitcoin/accountList.tsx` and in the account header. It is a presentational `SSAccountPasswordBadge` that only takes `passwordProtected`.

### B4. Adapter: `utils/accountPassword.ts` (all the complexity goes here)

```ts
lockAccountSecrets(account, password)        // sets password: derive public descriptors, move private fields into envelope
unlockAccountSecrets(account, password)      // returns DecryptedKey[] with private fields restored (in memory only)
changeAccountPassword(account, old, next)
removeAccountPassword(account, password)
verifyAccountPassword(account, password): Promise<boolean>
```

- **Setting a password** derives and stores the public `externalDescriptor`/`internalDescriptor` first. It reuses `getPublicDescriptorsForAccount` for singlesig, the cosigner xpub/descriptor for multisig keys, and `publicDescriptorFromPrivateKey` for WIF. Only then does it write the envelope, for every key at once, using a journal like `pinRekey`'s (`slots`, from/to) so a crash cannot leave keys in mixed states.
- `utils/decryption.ts` stays the PIN layer. Its callers get secrets without private fields when the key is locked. **Audit every `secret.mnemonic` / `secret.privateKey` reader** (list below) so that "no mnemonic" is never read as "seed dropped".

### B5. Wallet loading and signing

- `api/bdk.ts#getWalletData`: a locked key has no mnemonic, so build the wallet from the stored public descriptors (the `watchonly/importDescriptor` path). **Verify the BDK DB name**: `walletNameFromDescriptor(private)` vs `(public)` must give the same name, or the switch triggers a rescan. If they differ, compute the name from the public descriptor in both modes, or migrate the file. Add a test in `tests/unit/api/bdkWalletDb.test.ts`.
- Signing uses `wallet.signWithDescriptors(psbt, [privReceive, privChange])` with private descriptors derived from the unlocked secret, which is then dropped. Add `signTransactionWithSecrets(psbt, wallet, secrets)` to `api/bdk.ts`. `signTransaction` stays as it is for unlocked accounts.
- Multisig cosigner: `signPSBTWithSeed` already takes seed words, so it just gets them from `unlockAccountSecrets`.
- **Every signature asks for the password.** Nothing unlocked is cached between signatures, and the private descriptors are dropped right after `signWithDescriptors` returns.
- Payjoin sender (`signAndSend/signTransaction.tsx`): signing the receiver's proposal is a second signature, so it prompts again when the proposal arrives. If the user cancels, the app falls back to broadcasting the original transaction, the same as any payjoin failure.
- Receiving: see B5a.

### B5a. Receiving on protected accounts

**Plain receive needs no change.** Addresses come from the public descriptors, so showing an address or QR code and detecting incoming coins all work with the PIN alone.

**Payjoin receive** is the only case that signs: the receiver adds one of its own inputs and signs it. The flow:

- Polling only runs while the receive screen is open and the app is in the foreground (`usePayjoinReceiver` polls on an interval and again when the app becomes active), so the user is there when the sender's proposal arrives.
- `signPsbt` already returns `Promise<string> | string`. For a protected account, `receive.tsx` passes a `signPsbt` that opens `SSAccountPasswordPrompt` and waits for the answer.
- The prompt explains the request: the incoming amount, the input being added and the session's time left. After the user enters the password, the input is signed with `signWithDescriptors` and the private descriptors are dropped.
- **One prompt per proposal.** A new session status `'awaiting_password'` makes `pollMailbox` and `finalizeOnce` skip that session while the prompt is open, so the poll interval cannot stack prompts.
- **If the user cancels**, or the session expires while waiting, the session ends as `'fallback'`. The sender's own timeout then broadcasts the original transaction, which still pays the receive address, so the user still gets the money without the payjoin.
- **App goes to the background while waiting**: the prompt is dropped when the app locks. When the app reopens and polling resumes, it asks again if the session is still live.
- Manual (offline) payjoin (`processManualOriginalPsbt` in `receive.tsx`): the user has pasted the PSBT and is present, so it prompts directly.
- Ark board receives (`useArkBoardPayjoin.ts`) add no wallet inputs and never sign with the account, so they need no change.
- Wrong passwords in this prompt count toward the same per-account backoff and erase limit (B6a).

Logic goes in `utils/payjoinPasswordSign.ts` (pure: decides when to prompt, and maps a cancel or timeout to `'fallback'`). `receive.tsx` only wires the prompt.

### B6. Password prompt UX

- New `components/SSAccountPasswordPrompt.tsx`, a modal that only renders and receives callbacks. Logic lives in `hooks/useAccountPasswordUnlock.ts` (TanStack `useMutation`).
- Per-account backoff after wrong passwords, using the same `utils/pinLockout.ts` schedule. The failure count and `lockedUntil` are persisted per account id in the auth store.
- No session cache: the prompt opens for every signature and every export.

### B6a. Wrong-password erase option (default off)

This works like the PIN tries setting:

- Settings → Security → **Account passwords**: a checkbox "Erase account keys after wrong passwords", default **off**. When it is on, a slider sets the limit, reusing `SETTINGS_PIN_MIN/MAX_POSSIBLE_TRIES`.
- Stored as `accountPasswordTriesPolicy: 'unlimited' | 'wipe'` and `accountPasswordMaxTries` in the auth store, with a migration that defaults to `'unlimited'`.
- Reaching the limit **deletes the whole account**: key secrets, the nostr account secret and state, the BDK wallet database, payjoin sessions, labels and history. It does not run the full-app wipe, so other accounts stay.
- Extract the account-settings `deleteThisAccount` (cancel the sync, `deleteAccount`, `removeAccountWallet`) into `utils/deleteBitcoinAccount.ts`. The erase path also deletes the wallet DB file (`deleteWalletDb`) and the account's payjoin sessions, which the manual delete does not do today. Fix both paths together.
- After the delete: close the prompt, go to the account list, and show a toast saying the account was deleted after too many wrong passwords.
- Turning erase **on** asks the user to confirm they have a seed backup, because the account is gone for good. Turning it **off** asks for the app PIN, the same rule as A4.
- Risk to state in the settings text: anyone who knows the app PIN can delete a protected account on purpose by typing wrong passwords. That is the trade-off of turning this on.
- The prompt shows the tries left with the warning colors from `usePinTriesFeedback`. Extract the shared part of that hook rather than copying it.
- Logic goes in `utils/accountPasswordAttempts.ts` (pure), with tests for counting, the limit, the erase and the reset on success.
- Settings → Account → Security: **Set / Change / Remove password**. Setting a password requires a confirmed seed backup and a "there is no recovery" acknowledgement (checkbox + warning modal).

### B7. Call sites to update (`rg secret.mnemonic|secret.privateKey|decryptAccountKeySecret`)

| Call site                                                                                                                                                                                 | Needs password?                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `signAndSend/signTransaction.tsx`, `previewTransaction.tsx` (`useDecryptedKeys`)                                                                                                          | yes, to sign                          |
| `hooks/usePSBTManagement.ts` (multisig seed signing)                                                                                                                                      | yes                                   |
| `address/[addr]/signMessage.tsx`, `address/[addr]/index.tsx` (private key view)                                                                                                           | yes                                   |
| `settings/export/seedWords.tsx`, `multiSig/export/seedWords.tsx`                                                                                                                          | yes                                   |
| `settings/export/descriptor.tsx`, `descriptors.tsx`                                                                                                                                       | public: no; private option: yes       |
| `hooks/useArkAccountBuilder.ts` (mnemonic from bitcoin account)                                                                                                                           | yes                                   |
| `utils/accountWallets.ts`, `hooks/useGetAccountWallet.ts`, `services/accountReceiveAddress.ts`, `hooks/useGetAccountAddress.ts`, `hooks/useAccountPublicKeys.ts`, `hooks/useNostrSync.ts` | no, public path                       |
| `utils/key.ts#isSeedDropped`, `utils/account.ts#hasStoredMnemonic`                                                                                                                        | must treat `locked` as "seed present" |
| `utils/account.ts#dropSeedFromKey`                                                                                                                                                        | no password: drop the envelope        |
| `settings/developer.tsx` backup export + `utils/keyBackup.ts`                                                                                                                             | export the envelope as is (see B8)    |

### B8. Backup / restore

- A plaintext backup would bypass the password. Export `lockedSecret` (the envelope) instead of `seedWords`/`privateKey` for locked keys, and bump the backup format version.
- `utils/recoverBackup.ts` and `keyBackup.ts#secretFromBackupKey` restore the envelope verbatim. `utils/backupSummary.ts` counts locked keys separately.
- An older app restoring a newer backup must fail clearly rather than silently drop keys. This needs a version check.

### B9. Interactions

- **PIN change / KDF migration**: no change thanks to the outer-layer design. Add a test that re-keys a locked secret and then unlocks it with the password.
- **Duress / max-tries wipe**: `deleteAllKeySecrets` already removes envelopes.
- **Account deletion**: no change.
- **Memory hygiene**: unlocked secrets live only in local variables or the component state of the signing flow, never in Zustand or React Query caches.

### B10. Tests

- `accountPassword.test.ts`: round trip; wrong password returns false (no throw path leaks); change and remove; crash-journal recovery; KDF config persisted.
- `pinRekey.test.ts`: re-keying with a locked secret.
- `decryption.test.ts`: a locked secret returns the public fields only.
- `key.test.ts`: `isSeedDropped` is false for a locked key.
- `bdkWalletDb.test.ts`: same DB path for public vs private descriptors.
- `recoverBackup.test.ts`: envelope round trip, and a clear error on an unknown version.
- `accountPasswordRules.test.ts`: each rule, the length bounds and the common-password list.
- `accountPasswordAttempts.test.ts`: never erases under `'unlimited'`, and under `'wipe'` deletes only that account, including its wallet DB and payjoin sessions.
- `payjoinPasswordSign.test.ts`: one prompt per proposal, a cancel or timeout becomes `'fallback'`, and a lock drops the prompt.
- `usePayjoinReceiver` test: polling skips a session in `'awaiting_password'`.
- Hook tests for `useAccountPasswordUnlock`: backoff, a prompt for every signature, and nothing kept after a signature.
- `db` mapper test: the `password_protected` column round trip.

---

## Delivery: one PR

Title: `feat: unlimited PIN tries and password-protected accounts`

One branch, one commit per step, in this order. Each commit should pass `pnpm run check` and `pnpm run test` on its own so the PR can be reviewed commit by commit:

1. `feat: option to keep the wallet after failed PIN tries` (A1 to A5, with lockout).
2. `refactor: shared KDF helper for PIN and account passwords` (extract from `pinKdf.ts`, no behavior change).
3. `refactor: one delete path for bitcoin accounts` (`utils/deleteBitcoinAccount.ts`, which now also removes the wallet DB and payjoin sessions).
4. `feat: account password envelope and adapter` (B2 to B4, no UI; tests).
5. `feat: load password-protected accounts from public descriptors` (B5 wallet load + DB-name check).
6. `feat: ask for the account password to sign and export` (B5 signing, B6, B7).
7. `feat: payjoin receive on password-protected accounts` (B5a).
8. `feat: option to delete accounts after wrong passwords` (B6a).
9. `feat: keep account passwords in backups` (B8).
10. `docs: changelog and locales`.

Since it ships as one PR, the code never needs a temporary "payjoin receive off for protected accounts" guard.

PR body: the problem (a wrong PIN can only wipe everything, and every account's seed is one PIN away), then how it is fixed, following parts A and B. It lists the security trade-offs (A4, B6a), the backup format bump (B8) and the BDK DB-name check (B5).

Follow-up, separate PR: password protection for nostr identities, Ark and ecash mnemonics.

## Decisions

- **Signing**: ask for the password on every signature, with no session cache.
- **PIN length**: no new minimum under unlimited tries. The lockout is enough.
- **Password rules**: 8 to 128 characters; lowercase, uppercase, digit and symbol; not a common password; entered twice.
- **Badge**: show a lock badge, backed by a `password_protected` column.
- **Delivery**: a single PR, with one commit per step.
- **Other secrets**: nostr, Ark and ecash come later, in a follow-up PR.
- **Payjoin send**: asks for the password twice (original transaction, then the proposal).
- **Payjoin receive**: stays on for protected accounts and asks for the password when the proposal arrives (B5a).
- **Wrong passwords**: never erase by default. An opt-in setting deletes the whole account after N wrong passwords.

## Implementation notes

Where the code differs from the plan above:

- **A1**: no persist version bump. Zustand merges new fields with their
  defaults, so older installs get `pinTriesPolicy: 'wipe'` without a
  migration. Switching back to `wipe` clamps the failures counted while
  unlimited, so the next correct PIN cannot wipe.
- **B2**: the envelope seals the **whole** original secret (including xpubs,
  descriptors, and fingerprints) with nothing left readable outside the
  envelope. All account metadata, balances, addresses, transactions, UTXOs,
  and labels are encrypted in SQLite `accounts.locked_data` under the same
  password-derived key, and plaintext child tables + BDK DB files are
  scrubbed while locked. Only the account name and lock badge are accessible
  with PIN alone; unlocking loads the vault into an in-memory session that
  clears automatically on lock or app lock.
- **B4**: the journal holds only the next secrets and is itself encrypted
  under the PIN, because removing a password writes the open seed into it.
  A PIN change settles any pending journal before it re-keys, and probes
  key slots for locked stubs whose `key_count` is hidden from SQLite.
- **B5**: locked accounts are never opened in BDK or auto-synced; setting a
  password or locking an account deletes its BDK database file on disk.
  Once unlocked, the full wallet opens in memory and signing/key export
  continue to prompt for the password on every operation.
- **B5a**: no `'awaiting_password'` status. `pollOnce` already holds
  `pollingRef` for the whole poll, signing included, so prompts cannot
  stack. A cancelled signature throws `SigningCancelledError`, which the
  sender turns into a fallback right away (no relay retries) and the
  receiver ends as `'fallback'`.
- **B6**: an app lock cancels an open prompt.
- **B7**: protected accounts are not offered to back an Ark wallet (Ark keeps
  its own copy of the mnemonic) or to copy a key into another account.
  Builder keys are never protected, so the multisig builder export is
  unchanged.
- **B8**: no new version check is needed on restore. An older app refuses a
  `lockedSecret` key with "Backup key missing seed data", so it fails clearly
  instead of dropping the key.
