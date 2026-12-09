# react-native-bdk-sdk: changes for quick address checks

Status: merged in
[Psycarlo/react-native-bdk-sdk#24](https://github.com/Psycarlo/react-native-bdk-sdk/pull/24)
(issue #23) and released in 0.9.0. The app still pins 0.8.0.

Until the app moves to 0.9.0, it runs its own quick check
(`apps/mobile/api/addressActivity.ts`, `apps/mobile/utils/quickCheck.ts`). It
asks the server only about addresses whose history can change if none is
reused: those holding a UTXO, those with an unconfirmed transaction, and the
unused ones after the last used address, up to the stop gap. When nothing
changed, the BDK sync is skipped. When something changed, BDK still checks
every revealed address, one request at a time, which is what the SDK changes
below fix. On "Check all addresses" (or when the account has never synced),
every address is checked.

## 1. Sync a chosen set of scripts

Today `ffi/src/wallet.rs` builds the request with
`wallet.start_sync_with_revealed_spks()`. Add methods that take the request
contents from the caller:

```ts
wallet.syncScriptsWithElectrum(
  client: ElectrumClient,
  request: { scripts: Script[]; outpoints: OutPoint[]; txids: string[] },
  batchSize: bigint,
  inspector?: SyncScriptInspector,
  options?: { signal?: AbortSignal }
): Promise<void>

wallet.syncScriptsWithEsplora(
  client: EsploraClient,
  request: { scripts: Script[]; outpoints: OutPoint[]; txids: string[] },
  parallelRequests: bigint,
  inspector?: SyncScriptInspector,
  options?: { signal?: AbortSignal }
): Promise<void>
```

In Rust, build the request with
`SyncRequest::builder().spks(scripts).outpoints(outpoints).txids(txids)`,
run it on the client, then call `apply_update` and `persist` like the existing
sync does. Keep the existing methods for full checks.

## 2. List revealed scripts with their position

The app needs to pick the most recent addresses per keychain, so expose:

```ts
wallet.revealedScripts(keychain: KeychainKind): { index: number; script: Script }[]
```

The other option is to accept `(keychain, index)` pairs and derive the
scripts in Rust.

## 3. Configurable batch size

Electrum syncs use batch size 1 and Esplora uses one parallel request. Every
address is a separate round trip, which is very slow over Tor. Pass
`batchSize` and `parallelRequests` through on both the full scan and sync
methods. This is the biggest speed win on its own.

## 4. Honour the AbortSignal

The wrapper drops the `signal` option, so the app calls `wallet.raw.*` in
`apps/mobile/api/bdk.ts` `scanWithServer` to cancel stalled syncs. The new
methods, and the existing ones, should forward it.

## App side once the SDK ships

The app is already wired up behind runtime feature detection: it runs on
0.8.0 as before and uses the new methods once the SDK is bumped:

1. Bump `react-native-bdk-sdk` in `apps/mobile/package.json` to 0.9.0, then
   replace the structural types and casts in `api/bdk.ts`
   (`RawWalletWithPartialSync`, `createElectrumClient`, `createEsploraClient`)
   with the SDK's own types.
2. `api/bdk.ts` already passes `{ batchSize: BDK_ELECTRUM_BATCH_SIZE }` to
   `BdkElectrumClient` and `{ parallelRequests: BDK_ESPLORA_PARALLEL_REQUESTS }`
   to `BdkEsploraClient`.
3. `hooks/useSyncAccountWithWallet.ts` already builds `getPartialSyncTarget`
   (hot scripts, unspent outpoints, unconfirmed txids) and routes quick-check
   changes to `syncScriptsWithElectrum` / `syncScriptsWithEsplora` with
   `scope: 'quick'`, preserving `lastFullCheckAt`.
4. `syncWith*` and `scope: 'full'` remain in place for "Check all addresses"
   and fallback on SDK 0.8.0.
