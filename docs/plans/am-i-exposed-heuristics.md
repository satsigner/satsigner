# Roadmap: Integrating `am-i-exposed` Privacy Heuristics

**Status**: draft — planning only, no code yet  
**Branch**: `docs/am-i-exposed-heuristics-roadmap`  
**Upstream**: [Copexit/am-i-exposed](https://github.com/Copexit/am-i-exposed) (MIT License)

## 1. Goal

Bring `am-i-exposed`'s client-side Bitcoin privacy heuristics, scoring engine,
pre-broadcast checks, wallet-level audit, and privacy-first coin selection
guidance into Satsigner (`apps/mobile`) — running **100% locally on-device**
with zero new third-party network calls.

Satsigner already has strong building blocks that complement this work:
- Local address exposure & key-reuse analysis (`utils/addressExposure.ts`)
- UTXO control, bubble/list selection, exclusion/freezing, and STONEWALL
  (`utils/autoSelectUtxos.ts`, `utils/stonewall.ts`, `utils/excludeUtxo.ts`)
- Payjoin v2 support (`utils/payjoin*.ts`)
- BIP-329 labels (`utils/bip329.ts`, `utils/label.ts`)
- Explorer screens for transactions and addresses (`explorer/transaction/[txid]`,
  `explorer/address/[address]`)

Integrating `am-i-exposed`'s heuristic suite turns those pieces into an
end-to-end privacy feedback loop: **audit what you hold → choose coins safely →
check a transaction before signing/broadcasting → inspect past transactions and
addresses**.

## 2. Non-goals & Constraints

- **No silent network calls or external APIs.** Every heuristic in v1 runs
  strictly on data Satsigner already holds (synced wallet transactions, UTXOs,
  addresses, draft PSBTs) or on transactions fetched from the user's configured
  blockchain backend. Do **not** call `mempool.space` or Chainalysis APIs
  implicitly, and never silently change the user's server selection.
- **No WebAssembly / browser-only dependencies in React Native.**
  `am-i-exposed` uses a Rust/WASM Boltzmann engine and Web Workers on web, plus
  optional 5.8 MB–93 MB binary entity filters. On mobile, pure TypeScript
  heuristics land first; native Boltzmann (Rust FFI / JSI) and opt-in entity
  databases are isolated to later phases so APK/IPA size stays lean.
- **Keep orchestration pure and UI dumb.** All heuristic logic lives in a
  pure TypeScript domain module (`apps/mobile/utils/privacy/` or a shared
  workspace package) with zero React/Zustand/network imports. Adapting
  Satsigner's `Transaction`, `Utxo`, `Address`, and draft PSBT models to the
  analysis input type happens at a single adapter boundary.
- **Respect Satsigner coding guidelines.** Prefer `const` over `let`, avoid type
  casting, no `useEffect`/`useMemo`/`useCallback`, i18n all user-facing finding
  titles/descriptions/recommendations in `apps/mobile/locales/en.json`, and
  back every ported heuristic with unit tests.
- **Licensing & attribution.** `am-i-exposed` is MIT-licensed. Preserve its
  copyright notice and MIT license header/attribution for any ported modules
  and test vectors.

## 3. Inventory of `am-i-exposed` Heuristics & Mobile Fit

`am-i-exposed` ships 34 core heuristics (28 transaction-level, 6 address-level),
cross-heuristic scoring rules, wallet-level heuristics, pre-broadcast checks,
privacy-ranked coin selection, and optional multi-hop chain/entity/Boltzmann
modules.

| Layer | `am-i-exposed` modules | Data needed | Mobile fit |
| --- | --- | --- | --- |
| **Pure tx heuristics (26)** | Round amounts (`h1`), change detection (`h2`), CIOH (`h3`), CoinJoin (`h4`), fees (`h6`), OP_RETURN (`h7`), wallet fingerprint (`h11`), anonymity set (`anon`), timing (`timing`), script type mix (`script`), dust output (`dust`), dust spending (`dust-spend`), coinbase (`coinbase`), multisig (`h17`), peel chain (`peel`), consolidation (`consolidation`), unnecessary input (`unnecessary`), CoinJoin premix (`tx0`), BIP69 (`bip69`), BIP47 (`bip47`), exchange pattern (`exchange`), coin selection fingerprint (`coinsel`), witness analysis (`witness`), post-mix (`postmix`), Ricochet (`ricochet`), UTXO age spread (`utxo-age`) | Single tx with prevout values/scripts (plus parent/child hints where available) | **High** — pure TypeScript, instant on-device |
| **Pure address heuristics (6)** | Address reuse (`h8`), UTXO exposure (`h9`), address type (`h10`), spending patterns (`spending`), recurring payments (`recurring`), high activity (`highactivity`) | Address stats, UTXOs, tx list | **High** — complements `addressExposure.ts` |
| **Cross-heuristic rules & scoring** | `cross-heuristic/` (CoinJoin suppressions, deterministic link cap at grade F, compound scoring, behavioral rollup), `scoring/score.ts` (0–100 + A+..F) | Raw findings array | **High** — pure TypeScript |
| **Pre-broadcast checklist** | `pre-broadcast-checklist.ts` (top privacy leaks + fee/dust/RBF/locktime/reused-output safety checks) | Unsigned/draft tx + fee estimates + known address counts | **High** — direct fit for `previewTransaction` / `signTransaction` |
| **Wallet-level audit & clusters** | `wallet-audit.ts`, `wallet-behavior.ts`, `wallet-clusters.ts`, `wallet-heuristics.ts` (merges, toxic change exposure, peel chains, UTXO origin classes, linkage clusters) | Synced `Account` (`addresses`, `transactions`, `utxos`, BIP-329 labels) | **High** — runs offline on synced account state |
| **Privacy-first coin selection advisor** | `coin-selection.ts` (Pareto-pruned plans ranked by hard-rule violations, label/origin merges, change detectability, linkage clusters, fee) | Account UTXOs, linkage clusters, BIP-329 labels, payment amount + fee rate | **High** — integrates with Satsigner's UTXO selector & auto-select |
| **Entropy / Boltzmann** | `heuristics/entropy.ts` (JS estimator) + Rust/WASM Boltzmann link-probability matrix | Input/output values | **Medium** — JS heuristic in Phase 1; native Rust Boltzmann FFI deferred to Phase 6 |
| **Multi-hop chain tracing** | `chain/` (`backward`, `forward`, `recursive-trace`, `taint`, `clustering`, `temporal`, `prospective`) | N-hop parent/child tx fetches from user's backend | **Medium** — bounded depth, opt-in, backend-capability gated (Phase 5) |
| **Entity & OFAC matching** | `entity-detection.ts`, `entity-filter/` (5.8 MB core hash index / 93 MB full Bloom+index), `cex-risk/` | Local binary filter downloaded on demand | **Low / Deferred** — opt-in downloadable pack in Phase 6 to avoid bloating APK/IPA |

## 4. Architecture in Satsigner

### 4.1 Pure Analysis Engine (`apps/mobile/utils/privacy/`)

Keep all ported analysis code self-contained and pure:

```text
apps/mobile/utils/privacy/
  types.ts                    # Canonical AnalysisTx, AnalysisAddress, AnalysisUtxo, Finding, Grade, ScoringResult
  adapters/
    accountTxAdapter.ts       # Satsigner Transaction / Utxo / Address -> canonical analysis types
    draftTxAdapter.ts         # Draft PSBT / signAndSend state -> canonical AnalysisTx
    explorerTxAdapter.ts      # Explorer transaction/address payload -> canonical analysis types
  scoring/
    score.ts                  # Base score (70 tx / 93 address), grade A+..F, sentiment
    crossHeuristic.ts         # CoinJoin suppressions, deterministic-link F cap, compound rules
  heuristics/
    tx/                       # Pure transaction heuristics (h1..h17, bip69, dust, peel, etc.)
    address/                  # Pure address heuristics (h8..h10, spending, recurring, highactivity)
    registry.ts               # Ordered registry + single-pass runner
  preBroadcast.ts             # Pre-broadcast checklist for draft/unsigned transactions
  wallet/
    behavior.ts               # Wallet tx graph, UTXO origin classification
    clusters.ts               # Certain & inferred linkage clusters
    heuristics.ts             # Merges, change exposure, peel chains
    audit.ts                  # Holistic Account privacy audit
    coinSelectionAdvisor.ts   # Privacy-ranked candidate coin sets + warnings
  chain/                      # (Phase 5) Bounded multi-hop tracing using user's backend
```

### 4.2 Data Gap to Close at the Adapter Boundary

Satsigner's `Transaction` model (`types/models/Transaction.ts`) stores `vin`
with `previousOutput: { txid, vout }`, `scriptSig`, `sequence`, `witness`, and
optional `value`, but does not always carry the input's resolved `address` or
`scriptpubkey_type` inline.

The adapter (`accountTxAdapter.ts`) should:
1. Resolve input prevout `address`, `value`, and `scriptType` from the
   account's synced `transactions` / `utxos` map whenever available.
2. Gracefully mark prevout fields as unknown when an external input's parent tx
   is not in local state, and ensure every heuristic guards missing prevouts
   cleanly (returning no false positives instead of throwing).
3. For draft transactions in `signAndSend`, resolve prevout fields from the
   PSBT (witness/non-witness UTXO) first and enrich account-owned inputs from
   selected `Utxo[]` and account `Address[]`. Do not assume every draft input
   belongs to the account: a negotiated Payjoin proposal includes receiver
   inputs not present in the sender's UTXOs, so any unavailable prevout fields
   must be marked unknown.

### 4.3 i18n & Finding Presentation

Instead of hardcoding English prose inside heuristics, each `Finding` returns a
stable `id`, `severity`, `confidence`, `scoreImpact`, and typed `params`. A
thin formatter resolves localized titles, explanations, and actionable
recommendations from `apps/mobile/locales/en.json` under a `privacy.findings.*`
namespace.

## 5. Phased Implementation Roadmap

### Phase 0 — Upstream Pinning, Licensing & Adapter Contract

- Pin a specific `Copexit/am-i-exposed` release tag/commit as the reference
  baseline (currently `v0.48.0`) and add MIT attribution in
  `apps/mobile/utils/privacy/LICENSE.am-i-exposed`.
- Define the canonical analysis types (`AnalysisTx`, `AnalysisAddress`,
  `AnalysisUtxo`, `Finding`, `ScoringResult`, `Grade`) and build
  `accountTxAdapter.ts`, `draftTxAdapter.ts`, and `explorerTxAdapter.ts`.
- Audit which `Transaction` fields are populated by BDK / Electrum / Esplora /
  RPC sync so prevout resolution works consistently across all backends.
- Add golden fixture tests ported from `am-i-exposed`'s fixture corpus
  (`sweep`, `consolidation`, `address-reuse`, `batch-payment`, `whirlpool`,
  `wabisabi`, `joinmarket`, `dust-attack`, `op-return`, `taproot-script-path`)
  to lock parity from day one.

### Phase 1 — Core Transaction & Address Heuristics + Scoring Engine

Port the pure TypeScript heuristics and scoring pipeline:
- **Scoring & cross-heuristic rules**: `calculateScore`, `scoreToGrade`,
  `getSummarySentiment`, CoinJoin suppressions, deterministic-link F cap,
  compound scoring.
- **Core tx heuristics (26 pure TS)**: `coinbase`, `round-amount`,
  `change-detection`, `cioh`, `coinjoin`, `entropy` (JS estimator),
  `fee-analysis`, `op-return`, `wallet-fingerprint`, `anonymity-set`, `timing`,
  `script-type-mix`, `dust-output`, `dust-spending`, `multisig-detection`,
  `peel-chain`, `consolidation`, `unnecessary-input`, `coinjoin-premix`,
  `bip69`, `bip47-notification`, `exchange-pattern`, `coin-selection`,
  `witness-analysis`, `post-mix`, `ricochet`, `utxo-age-spread`.
- **Address heuristics (6 pure TS)**: `address-reuse`, `utxo-analysis`,
  `address-type`, `spending-analysis`, `recurring-payment`,
  `high-activity-address`.
- **Integration with existing `addressExposure.ts`**: Keep `addressExposure.ts`
  as the source of truth for cryptographic key-reuse / quantum risk (`danger`,
  `latent`, `reused`, `clean`) and surface `am-i-exposed` address findings
  alongside it rather than duplicating reuse detection.
- **Deliverable**: Tested pure TS engine
  (`pnpm --filter @satsigner/mobile run test:unit`) with zero UI changes yet.

### Phase 2 — Pre-Broadcast Privacy & Safety Check in Sign & Send

Surface the highest-leverage protection right before a user signs or broadcasts:
- Port `pre-broadcast-checklist.ts` (top negative privacy findings + safety
  items: absurd/high/low fee, dust outputs, RBF signaling, missing locktime,
  reused recipient/change output, unsigned/partial status).
- Wire into the `signAndSend` flow (`ioPreview.tsx`, `previewTransaction.tsx`,
  and Payjoin proposal signing in `signTransaction.tsx`):
  - Show a compact privacy score badge (`A+`..`F`) and expandable findings
    sheet (`SSPrivacyScoreBadge`, `SSPrivacyFindingsSheet`).
  - Highlight deterministic links (grade `F`) and high-severity warnings
    (e.g. toxic change, dust co-spend, address reuse, unnecessary inputs) with
    clear one-tap links back to coin selection or Payjoin/STONEWALL options.
  - For negotiated Payjoin proposals, run the heuristics on the proposal PSBT
    after `validatePayjoinProposal` and before `signPsbt`, surfacing the
    proposal's findings before the signed transaction is stored (a rejected
    proposal or failed signature falls back to the already-analyzed original
    PSBT).
  - Keep it strictly advisory (never block signing a valid emergency sweep).
- Add unit tests covering draft PSBT conversion and checklist edge cases
  (STONEWALL drafts, Payjoin drafts, RBF/CPFP fee replacements).

### Phase 3 — Wallet-Level Privacy Audit & Account Health

Give users visibility into their whole account's privacy posture:
- Port `wallet-behavior.ts`, `wallet-clusters.ts`, `wallet-heuristics.ts`, and
  `wallet-audit.ts`:
  - Classify UTXO origins (`coinjoin`, `coinjoin-change`, `change`, `payment`,
    `consolidation`, `dust`).
  - Build certain linkage clusters (CIOH / shared address) and inferred linkage
    groups (sibling outputs and descendants).
  - Detect wallet-wide address reuse, dust UTXOs, toxic change, post-mix
    merges, change exposure, and peel chains.
- Add an Account Privacy Audit screen reachable from the account dashboard /
  settings (and optionally surface a summary card in `settings/securityReport.tsx`
  alongside existing key-exposure checks):
  - Overall account privacy score & grade
  - UTXO origin breakdown and linkage cluster summary
  - Prioritized actionable recommendations (e.g. freeze dust UTXOs, avoid
    merging KYC and non-KYC clusters, sweep reused addresses).
- Run audit computation lazily on screen open (cached via TanStack Query keyed
  on account sync fingerprint) so normal account scrolling stays fast.

### Phase 4 — Privacy-First Coin Selection Advisor

Upgrade Satsigner's coin selection UX with `am-i-exposed`'s Pareto-pruned
privacy ranking (`coin-selection.ts`):
- Map Satsigner's BIP-329 labels and tags (`utils/label.ts`, `utils/bip329.ts`)
  and frozen/excluded UTXOs (`utils/excludeUtxo.ts`) into `CoinSelectionInput`
  (label origins, observer tags, frozen flag, linkage cluster, origin class).
- Expose privacy-ranked candidate plans in `selectUtxoList.tsx` and
  `selectUtxoBubbles.tsx`, plus a new `privacy-advisor` mode alongside
  Satsigner's existing `efficiency` and `privacy` (STONEWALL) auto-select
  options (`settings/features/autoSelectUtxos.tsx`).
- Show inline per-plan warnings (`same-tx`, `change-merge`, `coinjoin-mix`,
  `coinjoin-merge`, `toxic-change`, `mixed-scripts`, `merges-origins`) and
  per-coin origin hints when the user manually toggles UTXOs.
- Ensure STONEWALL and Payjoin flows continue to work cleanly without
  conflicting recommendations (per `resolveUriAutoSelectAlgorithm`).

### Phase 5 — Explorer & Transaction Detail Privacy Inspection

Extend privacy analysis to historical wallet transactions and the built-in
Explorer:
- **Account transaction detail** (`signer/bitcoin/account/[id]/transaction/[txid]`):
  add a collapsible "Privacy Analysis" card showing the tx score, grade,
  heuristic findings, and change-detection signals.
- **Explorer transaction & address views**
  (`explorer/transaction/[txid]`, `explorer/address/[address]`):
  run single-tx / single-address heuristics on whatever data the configured
  backend provides.
- **Optional bounded multi-hop chain trace** (porting `chain/backward.ts`,
  `chain/forward.ts`, `chain/taint.ts`, `chain/clustering.ts`):
  - Strictly opt-in ("Run 2-hop trace" button, never automatic on page load)
    because extra lookups reveal interest to third-party servers.
  - Gate via `utils/explorerCapabilities.ts` and warn clearly when the active
    backend is a public server (`utils/serverPrivacy.ts`), recommending a
    self-hosted node or embedded Floresta node.

### Phase 6 — Advanced Optional Capabilities (Post-v1)

Evaluate and ship only if justified by demand and binary-size budgets:
1. **Native Boltzmann Entropy Engine**:
   - Compile `am-i-exposed`'s Rust Boltzmann crate into a small Expo native
     module (similar to `modules/ss-floresta` / `ss-qr-scanner`) with strict
     timeout and I/O limits, replacing the JS entropy estimator for complex
     multi-input transactions and enabling a linkability probability matrix view.
2. **Opt-in Offline Entity & OFAC Filter Pack**:
   - Never bundle the 5.8 MB / 93 MB binary indexes inside the APK/IPA.
   - If users opt in under Settings, download the signed core index (~5.8 MB)
     to local app storage with SHA-256 verification and run `entity-detection`
     offline against it.
   - Respect Tor / SOCKS5 proxy settings for any pack download.

## 6. Testing & Verification Strategy

- **Parity / Golden Corpus Tests**: Port `am-i-exposed`'s golden transaction
  and wallet test vectors into `apps/mobile/tests/unit/privacy/` so scores,
  grades, and finding IDs match upstream behavior.
- **Adapter & Null-Safety Tests**: Verify every heuristic handles incomplete
  prevouts, unconfirmed transactions, SegWit/Taproot/multisig/watch-only
  accounts, and testnet/signet addresses without throwing.
- **Pre-broadcast & Coin Selection Tests**: Test STONEWALL, Payjoin, RBF/CPFP,
  frozen UTXOs, dust UTXOs, and BIP-329 KYC/no-KYC label separation.
- **Performance Budget**: Benchmark `analyzeTransaction` (< 15 ms on mid-range
  Android for a typical tx) and `auditWallet` (< 250 ms for a 500-tx wallet)
  under Hermes to ensure no UI jank.
- **Lint & Format**: From the repository root, all new code must pass
  `pnpm run check` (ultracite / oxlint / oxfmt) and
  `pnpm --filter @satsigner/mobile run test:unit`.

## 7. Open Questions to Resolve Before Phase 1

1. **Package location**: Should the pure privacy engine live inside
   `apps/mobile/utils/privacy/` or as a shared workspace package (e.g.
   `packages/privacy-heuristics`) so `apps/docs` or future desktop/web tools
   can reuse it?
2. **Coin selection defaults**: Should the `am-i-exposed` privacy-ranked
   advisor replace Satsigner's current `'privacy'` auto-select algorithm, or
   coexist as a separate mode alongside STONEWALL?
3. **Finding copy & tone**: `am-i-exposed`'s copy is intentionally blunt
   (e.g. grade F: "you might as well use Venmo"). Should Satsigner adopt a
   calmer, neutral security-focused tone consistent with `addressExposure.ts`
   and `securityReport.tsx`?
4. **Opt-in entity index**: Is a downloadable offline entity database desired
   for mobile, or should Satsigner stay 100% heuristic-only with zero external
   entity datasets?
5. **Upstream sync cadence**: Should we track `Copexit/am-i-exposed` manually
   at tagged releases (re-running golden corpus tests on each bump) or explore
   collaborating upstream on a standalone `@am-i-exposed/core` npm package?
