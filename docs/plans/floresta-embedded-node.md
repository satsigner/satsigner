# Plan: Embedded Floresta Node (Utreexo)

**Status**: draft — planning only, no code yet  
**Branch**: `feat/floresta`  
**Upstream**: [Floresta](https://docs.getfloresta.sh/floresta/) (`getfloresta/Floresta`)

## 1. Goal

Let Satsigner run an embedded, sovereign, Utreexo-based validating Bitcoin node
on-device using `libfloresta` (`floresta-chain`, `floresta-wire`,
`floresta-watch-only`, `floresta-electrum`, `floresta-compact-filters`,
`floresta-node`) as an opt-in blockchain backend alongside `electrum`,
`esplora`, and `rpc`.

Users who choose Floresta validate headers and Utreexo block proofs locally
without leaking wallet addresses/descriptors to third-party Electrum or Esplora
servers and without needing to operate a separate home server.

## 2. Non-goals (for v1)

- **No silent migration of existing users.** Default servers stay unchanged for
  existing installs (per `AGENTS.md` security policy). Floresta is strictly
  opt-in in Network Settings.
- **No full historical block storage or block serving.** Floresta runs pruned
  with Utreexo accumulator + optional local BIP-158 compact filters.
- **No full public mempool explorer.** Floresta only tracks locally submitted
  transactions in its own mempool; explorer features that require a global
  mempool/txindex degrade cleanly via `explorerCapabilities.ts`.
- **No background daemon guarantees while OS-suspended.** Mobile OSes suspend
  background processes; sync runs while foregrounded (and opportunistically in
  short OS-permitted windows, with Android foreground-service support as a
  follow-up if needed).

## 3. Architectural Choice: How Satsigner talks to Floresta

Two viable ways to embed `libfloresta` in React Native / Expo:

### Option A — Embedded `Florestad` + loopback Electrum server (Recommended for v1)

Run `floresta-node` (`Florestad`) in a native Rust library exposed through an
Expo native module (`apps/mobile/modules/ss-floresta`), binding its built-in
Electrum server to `127.0.0.1:<ephemeral-port>` (loopback only, never LAN).

- **Why this fits Satsigner cleanly**:
  - `react-native-bdk-sdk` (`BdkElectrumClient`), `api/electrum.ts`,
    `api/broadcast.ts`, `api/serverChain.ts`, and `api/addressSync.ts` already
    speak Electrum.
  - Descriptor/xpub registration (`watch-only` cache) and node lifecycle / sync
    progress / peer count / Utreexo accumulator state are controlled over the
    native module bridge (typed async methods + events).
  - Keeps JS/TS orchestration pure and pushes Rust/FFI complexity to the
    adapter boundary (`modules/ss-floresta`).
- **Tradeoffs**:
  - Loopback TCP socket overhead (negligible on-device).
  - Need to keep the `floresta-watch-only` descriptor list in sync with
    Satsigner accounts (and handle rescan when adding a new account/descriptor
    or changing birth height).

### Option B — Direct Rust FFI into `ChainState` + `UtreexoNode` + `AddressCache`

Expose every wallet/chain query directly over UniFFI/JSI without running
`floresta-electrum`.

- **Tradeoffs**:
  - Avoids loopback TCP, but requires implementing a custom BDK sync path (BDK
    currently syncs via `BdkElectrumClient`, `BdkEsploraClient`, or
    `BdkRpcClient`) or writing custom JS/Rust mappers for every wallet sync,
    broadcast, address history, and explorer call.

**Decision to confirm before Phase 1**: Start with **Option A** (loopback
Electrum + native lifecycle/status/descriptor API), keeping the native module
interface clean so direct FFI queries can be added later if needed.

## 4. Critical Technical Risks & Feasibility Spikes (Phase 0)

Before writing app integration code, validate the hardest native constraints:

1. **`libbitcoinkernel` cross-compilation on Android (arm64-v8a) and iOS (arm64)**
   - `floresta-chain` uses `bitcoinkernel` (C++ / Bitcoin Core validation
     engine) behind the `chain-bitcoinkernel` feature.
   - Spike: compile `floresta` with `chain-bitcoinkernel` for
     `aarch64-linux-android` (Android NDK) and `aarch64-apple-ios` /
     `aarch64-apple-ios-sim`. Measure binary size impact and build time.
   - Determine fallback if `bitcoinkernel` C++ toolchain is blocked on either
     platform (e.g. `floresta-chain` without `bitcoinkernel` vs. prebuilt
     artifacts).
2. **AssumeUtreexo & PoW Fraud Proofs for mobile IBD**
   - Full IBD from genesis on a phone is too slow for day-one UX.
   - Verify `AssumeUtreexoValue` + `AssumeValidArg` + PoW fraud proofs in
     current Floresta (`v0.10.0` / `floresta` crate `0.6.0`) on `signet`,
     `testnet`, and `bitcoin` (mainnet): measure time-to-tip, RAM peak, and
     disk footprint (`FlatChainStore` + `KvDatabase` + optional compact filters).
3. **Storage, lifecycle, and graceful shutdown**
   - Ensure `FlatChainStore` and `KvDatabase` survive abrupt mobile app kills
     without corrupting chainstate, and test clean shutdown via `kill_signal`
     on app backgrounding.
   - Verify per-network isolated datadirs under
     `${FileSystem.documentDirectory}floresta/<network>/`.
4. **APK / IPA size & Zapstore / Play constraints**
   - Measure `.so` / `.xcframework` size delta (note Satsigner ships arm64-only
     Android production builds).
5. **Tor / SOCKS5 proxy support**
   - Verify `UtreexoNodeConfig` SOCKS5 proxy configuration works with
     Satsigner's existing `ProxyConfig` (`types/settings/blockchain.ts`).

## 5. Satsigner Integration Plan

### Phase 1 — Native Module (`apps/mobile/modules/ss-floresta`)

Create a local Expo module (matching `ss-qr-scanner`, `ss-nfc-hce`,
`ss-privacy-curtain`) backed by a Rust crate (`crates/floresta-ffi` or inside
the module):

- **Lifecycle API**:
  - `start(config: FlorestaStartConfig): Promise<FlorestaEndpoint>` — starts
    node for a single network (`bitcoin | testnet | signet`), returns loopback
    Electrum URL (`tcp://127.0.0.1:<port>`).
  - `stop(): Promise<void>` — signals graceful shutdown and awaits flush.
  - `getStatus(): Promise<FlorestaStatus>` — state (`stopped | starting |
    syncing | ready | error`), `height`, `validatedHeight`, `headerHeight`,
    `inIbd`, `peerCount`, `assumeUtreexo`, `diskBytes`.
  - `subscribeStatus(listener)` — throttled progress events for UI.
- **Wallet / Rescan API**:
  - `addDescriptor(descriptor: string): Promise<void>`
  - `rescan(fromHeight: number): Promise<void>`
  - `wipeData(network?: Network): Promise<void>` — wired into
    `secureWipeAllWalletData()` (duress PIN / full wipe) and Settings storage
    cleanup.
- **Build & CI**:
  - Cross-compile scripts for Android (`aarch64-linux-android`, optional
    `x86_64-linux-android` for emulator) and iOS (`aarch64-apple-ios`,
    `aarch64-apple-ios-sim`).
  - Jest mock under `apps/mobile/__mocks__/` so unit/integration tests run
    without native binaries.

### Phase 2 — Blockchain Backend Type & Store

- Extend `BackendSchema` in `apps/mobile/types/settings/blockchain.ts`:
  `z.enum(['electrum', 'esplora', 'rpc', 'floresta'])`.
- Extend `ServerSchema` with optional `florestaConfig` (e.g.
  `useAssumeUtreexo`, `useCompactFilters`, `connectPeer` / custom peer,
  `allowDnsSeeds`).
- Update `apps/mobile/utils/serverPrivacy.ts`:
  - `getServerPrivacy` returns `'node'` for `backend === 'floresta'` (same
    sovereignty tier as user's own Bitcoin Core RPC, never treated as public).
- Add a dedicated `apps/mobile/services/florestaNode.ts` + Zustand/TanStack
  state to manage the active native node instance:
  - Only run when the selected network's active server has `backend ===
    'floresta'`.
  - Restart/switch datadir cleanly when `selectedNetwork` changes.
  - Stop cleanly on app background / lock / duress wipe.
  - Register public descriptors of active accounts for the selected network
    (never pass private key material to Floresta — guard with
    `descriptorHasPrivateKeyMaterial`).

### Phase 3 — Sync, Broadcast, Connection Test, and Explorer Wiring

Wire `'floresta'` exhaustively across all backend switch points:

- `apps/mobile/api/bdk.ts` — route `'floresta'` through the loopback Electrum
  URL once node is ready (ensuring descriptors are registered and synced).
- `apps/mobile/api/broadcast.ts` — broadcast via loopback Electrum (which
  submits to Floresta's mempool and announces to P2P peers).
- `apps/mobile/api/serverChain.ts` — read tip height and block hashes from
  Floresta status / loopback Electrum.
- `apps/mobile/services/connectionTest.ts` — add `floresta` probe reporting
  node state, peer count, IBD progress, and validated height.
- `apps/mobile/utils/explorerCapabilities.ts` — add `'floresta'` capability
  matrix (local validated chain/headers/tx lookup for watched wallets; honest
  unavailable messages for global mempool stats / arbitrary address history /
  difficulty adjustment unless Mempool explorer fallback is configured).
- `apps/mobile/api/addressSync.ts`, `addressActivity.ts`,
  `transactionOutspends.ts`, `services/wifSweep.ts`,
  `utils/feeReplacement.ts`, `utils/diagnostics/checks/bitcoin.ts` — handle
  `'floresta'` explicitly (no silent fallthrough).

### Phase 4 — Network Settings & Status UI

- `settings/network/[network].tsx` & `settings/network/server.tsx`:
  - Add **Floresta (Embedded Utreexo Node)** option per network (starting with
    `signet` and `bitcoin` / `testnet`).
  - Show clear privacy & resource explanation (sovereign validation, disk/data
    usage, Wi-Fi recommendation for initial sync, AssumeUtreexo toggle).
  - Node status card: sync progress bar (headers / validated blocks), peer
    count, storage used, "Rescan from height", and "Reset node data" actions.
- Account sync & top status indicator:
  - Distinguish "Node syncing (IBD)" from "Wallet syncing" so users understand
    why first-run sync takes longer than a public Electrum server.
- All user-facing strings added to `apps/mobile/locales/en.json` (i18n).

### Phase 5 — Security, Privacy & Testing

- **Security audit**:
  - Loopback Electrum binds strictly to `127.0.0.1` (never `0.0.0.0`).
  - Never pass private keys or xprvs to Floresta — public descriptors only.
  - Wire Floresta datadir deletion into duress PIN / wallet wipe flow.
  - Confirm Proxy/Tor settings apply to Floresta P2P connections and DNS seeds
    are disabled when proxy is enabled (avoid DNS leaks).
  - Confirm zero silent server migration on upgrade.
- **Tests**:
  - Unit tests for `BackendSchema`, `serverPrivacy`, `explorerCapabilities`,
    `florestaNode` lifecycle state machine, and backend dispatchers
    (`broadcast`, `serverChain`, `connectionTest`).
  - Integration test against a local regtest/signet Floresta instance (or
    mocked native module) verifying start → descriptor register → sync →
    broadcast → stop → wipe.
  - Manual device QA on Android (arm64-v8a) and iOS (arm64): signet full sync
    with AssumeUtreexo, receive + send tx, app background/kill recovery,
    network switch, duress wipe.

## 6. Open Questions to Resolve Before Coding

1. **Scope of v1 platforms**: Ship Android + iOS together, or land Android
   first while finalizing iOS `libbitcoinkernel` xcframework build?
2. **AssumeUtreexo default**: Enabled by default for mobile UX (with a toggle
   for full genesis validation), or opt-in?
3. **Compact filters (`floresta-compact-filters`)**: Enable by default for
   faster future wallet rescans, or keep off by default to save mobile disk
   space?
4. **Fee estimation**: Floresta does not run a full global mempool, so
   `estimatesmartfee` is limited. Should fee estimates fall back to the
   configured Mempool oracle (with clear UI attribution) or manual fee entry
   when in strict-sovereign mode?
5. **Pinning Floresta version**: Target `floresta` crate `0.6.0` / release
   `v0.10.0` (exact pinned git tag / crate versions).
