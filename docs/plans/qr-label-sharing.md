# Plan: QR Code Label Sharing & Cross-Wallet Import

**Status**: draft
**Date**: 2026-04-17
**Scope**: Mobile app (`apps/mobile`), static website converter (`apps/website`), local CLI script (`tools/labels-to-qr`), upstream wallet proposals

## 1. Goal

Allow users to share and sync BIP-329 wallet labels via static or animated QR codes:

1. **SatSigner → SatSigner**: transfer labels between two SatSigner devices offline, without Nostr relays or file transfer.
2. **Other wallets → SatSigner**: import label exports from Sparrow, Bitcoin Safe, Nunchuk, and other BIP-329 wallets via:
   - a client-side converter page on `apps/website` (with a clear privacy disclaimer),
   - a minimal, auditable local terminal script linked from that page, and
   - future native QR label export/import PRs in other wallet projects.
3. **Safe merging**: merge scanned labels into existing account labels with deterministic handling of repeats, conflicts, and wallet mismatches.

## 2. State of the world (verified in codebase)

**BIP-329 parsing & export** (`apps/mobile/utils/bip329.ts`, `apps/mobile/types/bips/329.ts`)

- Supports `JSONL` (canonical BIP-329), `JSON`, and `CSV` (including wallet-specific aliases for Sparrow, Bitcoin Safe, and Nunchuk).
- `formatAccountLabels(account)` collects labels from `account.labels` plus fallback labels on transactions, UTXOs, and addresses.
- `toLabel()` currently drops records whose `label` string is empty — which silently drops `spendable: false` (frozen coin) records that have no text label.

**Label import/export UI & persistence**

- `.../settings/export/labels.tsx`: supports `JSONL` / `JSON` / `CSV` with clipboard copy and file share (`shareFile`). No QR export.
- `.../settings/import/labels.tsx`: supports `JSONL` / `JSON` / `CSV` with clipboard paste and file picker (`pickFile`). No QR scan.
- `apps/mobile/components/SSLabelConflict.tsx`: conflict solver already exists (`detectConflcits` + 4 strategies: `current`, `incoming`, `merge`, `manual`).
- `apps/mobile/db/mutations/labels.ts`: `importLabels()` runs `INSERT OR REPLACE INTO labels` and updates `transactions`, `utxos`, and `addresses`.
- `import/labels.tsx` unconditionally invokes `void sendLabelsToNostr(importedAccount)` after import.

**Animated QR infrastructure**

- **BBQR** (`apps/mobile/utils/bbqr.ts`, `apps/mobile/utils/bbrq/`): supports zlib compression (`encoding: 'Z'`) and file types `'U'` (UTF-8), `'J'` (JSON), `'P'` (PSBT), etc. Currently caps split parts at `BBQR_MAX_SPLIT_PARTS = 50`.
- **UR** (`apps/mobile/utils/ur.ts`): `createURBytesEncoder()` and `createURStreamDecoder()` already support `ur:bytes` fountain codes.
- **QR export modal** (`apps/mobile/components/SSPsbtQRExportModal.tsx`, `apps/mobile/hooks/usePsbtQrExport.ts`, `apps/mobile/utils/qrExport.ts`): PSBT-specific today, with density/speed sliders and RAW/UR/BBQR tabs.
- **Scanner** (`apps/mobile/components/SSCameraModal.tsx`, `apps/mobile/utils/walletQrPayload.ts`, `apps/mobile/utils/contentDetector.ts`):
  - `decodeBBQRWalletPayload()` assumes decoded BBQR bytes are either wallet descriptors/addresses or PSBT hex — arbitrary BIP-329 JSONL would be mis-returned as hex.
  - `ContentContext` has no `'labels'` context yet.

**Website** (`apps/website/`)

- Plain static HTML/CSS/JS deployed on Netlify, excluded from ultracite.
- Hosts standalone sub-pages (e.g. `/stack/`, `/bug-bounty/`, `/studio/`) and vendored scripts in `apps/website/vendor/`.

## 3. Wire format & QR transport

### Canonical payload

- **BIP-329 JSONL** (UTF-8, one JSON object per line, `\n`-delimited).
- Optional **compact export mode** (default on for QR): emits only `type`, `ref`, `label`, and `spendable` (only when `false`), omitting bulky optional metadata (`fmv`, `rate`, `fee`, `value`, `height`, `time`) unless the user opts into full metadata. This typically shrinks payloads by 40–60% before compression.

### QR encoding

1. **Primary: BBQR (`B$ZU...`, zlib-compressed UTF-8)**
   - BIP-329 JSONL is highly repetitive (`{"type":"tx","ref":"...","label":"..."}`); raw deflate (`Z`) typically achieves 65–80% compression, cutting frame count 3–5× versus uncompressed `ur:bytes`.
   - Uses standard BBQR file type `'U'` (UTF-8 text) on export; scanner accepts both `'U'` and `'J'` (JSON) for resilience.
   - Trivial to implement in browser JS and a tiny Python CLI script using stdlib `zlib` + `base32`.
2. **Secondary (scan + optional export): UR (`ur:bytes`)**
   - Uses Luby Transform fountain codes (`createURBytesEncoder` / `createURStreamDecoder`), so dropped frames do not force waiting for a full cycle.
   - Maximizes interoperability with wallets that already ship `bc-ur`.
3. **Static QR fallback (scan + export)**
   - Single static QR containing raw BIP-329 JSONL when the payload fits cleanly in one low-to-medium density QR (e.g. 1–3 labels).

### Security guardrails on decode

- **Decompression bomb protection**: enforce a hard cap on inflated BBQR `'Z'` output (e.g. `2 MiB` max decompressed bytes) and reject payloads exceeding max label count or per-label string length before JSON parsing.
- **Strict UTF-8 / schema validation**: parse with existing Zod `LabelSchema` (`JSONLtoLabels`, plus JSON/CSV fallback for static QRs); never `eval` or execute imported content.

### Scalability for large label sets

- Raise or parameterize the BBQR split cap for label exports (e.g. configurable up to 200 parts, or automatic multi-batch pagination: *"Batch 1 of 3"* when a wallet has thousands of labels).
- Support **filtered export** in SatSigner and the converter tools:
  - Compact vs. full BIP-329 fields.
  - Filter by type (`tx`, `output`, `addr`) or exclude empty/auto-generated labels.
  - Optional "only labels for existing UTXOs / recent transactions" slice for quick syncs.

## 4. Mobile app plan (`apps/mobile`)

### 4.1 Shared animated QR export component

- Extract the generic animated QR display, density slider, speed slider, and frame progress from `SSPsbtQRExportModal` / `usePsbtQrExport` into a reusable `SSAnimatedQRExportModal` (or generic `useAnimatedQrExport` hook).
- Keep PSBT export working unchanged; add a label exporter adapter (`createLabelQrChunks`) supporting `BBQR (Z+U)` (default), `UR (bytes)`, and static QR.

### 4.2 Export Labels screen (`.../settings/export/labels.tsx`)

- Add an **"Export as QR"** primary/secondary action alongside copy and file download.
- Inside the QR modal:
  - Toggle: **Compact QR** (essential fields only, on by default) vs. **Full metadata**.
  - Encoding selector: **BBQR** (default) / **UR**.
  - Density & speed controls + frame counter (`Frame i of N`) + pause/step buttons.
  - Enable screen-capture prevention while the label QR modal is visible (labels expose private financial metadata).

### 4.3 Import Labels screen (`.../settings/import/labels.tsx`) & Scanner

- Add a **"Scan QR"** button alongside clipboard paste and file import.
- Extend `ContentContext` with `'labels'` and add `'bip329_labels'` to `CONTENT_TYPES` in `apps/mobile/utils/contentDetector.ts`.
- Fix `apps/mobile/utils/walletQrPayload.ts` + `SSCameraModal.tsx`:
  - When `context === 'labels'` (or BBQR fileType is `'U'` / `'J'`), decode BBQR bytes as UTF-8 text instead of hex.
  - Accept BBQR (`U`/`J`), `ur:bytes`, `p{i}of{N}` raw chunks, and single static QR containing BIP-329 JSONL/JSON/CSV.
  - Show frame progress bar (received / total, or fountain percentage for UR).
- **Dry-run preview & account-mismatch check before committing**:
  - Inspect `origin` fingerprint (if present) against the target account's key fingerprint(s) and check address network prefixes (`bc1`/`tb1`, etc.). Warn clearly if labels appear to belong to a different wallet or network.
  - Show a concise summary before applying:
    - *X new labels*
    - *Y unchanged (skipped)*
    - *Z conflicts (need resolution)*
    - *W unmatched refs* (not currently in this account's synced txs/UTXOs/addresses — with toggle to import anyway for future syncs or skip).
- **Nostr sync interaction**:
  - Do not silently push QR-imported labels to Nostr relays if the user is using QR specifically to stay off Nostr.
  - If Nostr label sync is disabled on the account: no-op (verify `sendLabelsToNostr` does not enqueue anything).
  - If Nostr label sync is enabled on the account: show an explicit checkbox in the import preview (*"Also sync imported labels to Nostr"*, defaulting to off or clearly reflecting account setting).

## 5. Merging, repeats, and conflict handling

BIP-329 has no deletion tombstones, so QR label sync is **additive / union-merge** (label deletions do not propagate across devices).

### Deduplication & repeat handling

1. **Intra-payload deduplication**: normalize and collapse duplicate `(type, ref)` records inside the scanned payload before comparing against local labels (avoids duplicate conflict items and duplicate React keys in `SSLabelConflict`).
2. **Exact repeats**: if `(type, ref)` already exists locally with the same `label` and `spendable` state, silently skip it (idempotent re-scanning).
3. **Metadata enrichment**: if `label` text is identical but the incoming record adds previously missing optional metadata (`origin`, `keypath`, `fmv`, `rate`, `time`), merge the non-empty metadata fields without prompting a conflict.

### Conflict detection & resolution (hardening `SSLabelConflict`)

- Fix the `detectConflcits` typo → `detectConflicts` and key comparisons by **`(type, ref)`** rather than `ref` alone.
- Keep the 4 resolution strategies (`current`, `incoming`, `merge`, `manual`), with two improvements:
  1. **Smart `merge`**: split existing and incoming label text into normalized tags/segments (trimming whitespace and SatSigner tag delimiters), deduplicate case-insensitively, and rejoin — so merging `"Salary"` with `"Salary; Bonus"` yields `"Salary; Bonus"` instead of `"Salary; Salary; Bonus"`.
  2. **`spendable` conflicts & label-less frozen coins**:
     - Allow `toLabel()` / importer to retain BIP-329 records where `spendable === false` even when `label` is empty.
     - Surface `spendable` mismatches (e.g. local `spendable: true` vs incoming `spendable: false`) in conflict resolution rather than silently overwriting.
- Report accurate import counts (distinguishing labels saved to the `labels` table vs. matched to currently synced transactions/UTXOs/addresses).

## 6. Website converter tool (`apps/website/labels/`)

A standalone static page at `apps/website/labels/index.html` (`satsigner.com/labels`) that converts label exports from desktop wallets into animated QRs SatSigner can scan.

### Supported inputs

- BIP-329 `.jsonl` (Sparrow, Bitcoin Safe, Liana, SatSigner, etc.)
- BIP-329 `.json`
- Sparrow CSV (handling comment lines `#`, `Date (UTC)`, `Output`, `TXID`, `Value`, etc.)
- Nunchuk CSV
- Paste text or drag-and-drop / file picker

### Features

- Auto-detects format, parses and normalizes to BIP-329 JSONL, and displays a summary (count by type, invalid/skipped lines).
- Compact mode toggle (strip optional metadata for fewer frames) + encoding toggle (**BBQR** default / **UR `ur:bytes`**).
- Animated QR canvas with FPS slider, density selector, pause/resume, previous/next frame step, and batch selector for very large exports.
- **"Clear data"** button (plus automatic memory clear on `pagehide`/`beforeunload`).

### Privacy & security architecture

- **100% client-side, zero network**: bundle a vendored QR renderer and deflate/BBQR encoder in `apps/website/vendor/`; zero external CDN requests, zero analytics, zero telemetry.
- **Strict CSP in `apps/website/_headers`** for `/labels/*`:
  `Content-Security-Policy: default-src 'self'; connect-src 'none'; img-src 'self' data: blob:; script-src 'self'; style-src 'self'; form-action 'none'; base-uri 'none'`
  so the browser itself blocks any outbound network request.
- **Offline-capable**: page works when saved locally ("Save Page As" / cloned from repo) with no internet connection.
- **Prominent privacy disclaimer** above the upload area:
  - Explains *why* labels are sensitive (they tie Bitcoin addresses/UTXOs to real-world identities, counterparties, KYC exchanges, and amounts).
  - Explains the residual trust model of any web tool (even when 100% client-side, you trust the served HTML/JS at load time, your browser extensions, OS clipboard, and physical screen privacy).
  - Recommends disconnecting from the internet / using a clean browser profile, or using the local terminal script instead for high-sensitivity wallets.
- **Direct link to the local CLI script** in the GitHub repo (pinned release/tag URL + `sha256sum` verification snippet).

## 7. Local terminal script (`tools/labels-to-qr/`)

A minimal, single-file, easily auditable Python 3 script (`tools/labels-to-qr/labels_to_qr.py`, ~150–200 lines) for users who prefer not to touch a browser.

### Design

- **Zero-trust / easy to audit**: uses Python standard library (`zlib`, `base64`, `json`, `csv`, `argparse`, `time`) for parsing, normalization, and BBQR (`B$ZU...`) encoding.
- **Rendering options**:
  - Default: animated QR in the terminal using Unicode half-blocks (`▀`, `▄`, `█`, ` `) via a single optional dependency (`segno` or `qrcode`), **explicitly forcing black modules on a white background with a quiet zone** (so dark-mode terminals scan reliably!).
  - `--html out.html`: writes a self-contained offline HTML file and exits — zero terminal-font/contrast issues, still 100% local and auditable.
- **CLI flags**:
  - `labels_to_qr.py <file>` (or stdin `-`)
  - `--format auto|jsonl|json|csv`
  - `--compact` (default on) / `--full`
  - `--fps 4`
  - `--max-chars 400` (controls QR density)
  - `--batch-size 50` (splits huge label files into manageable scan sessions)
- Include a short `tools/labels-to-qr/README.md` with install, usage, and verification instructions.

## 8. Upstream PRs & ecosystem interoperability

To remove the need for an intermediate converter over time, propose native QR label export/import to other Bitcoin wallets:

1. **Standardize the wire convention first**
   - Document BIP-329 JSONL over **BBQR `'U'` (`Z` compressed)** and **`ur:bytes`** in a short spec / gist before opening PRs so wallets don't diverge.
   - Optionally open a discussion on Coinkite's BBQR spec (whether `'U'` with BIP-329 JSONL is preferred or a dedicated `'L'` file type makes sense) and Blockchain Commons' UR registry.
2. **Sparrow Wallet** (Java)
   - Already supports BIP-329 import/export and animated QR (`bc-ur` + BBQR).
   - Proposal: add "Export Labels as QR" / "Import Labels from QR" actions in the wallet label export/import flow.
3. **Bitcoin Safe** (Python / PyQt6)
   - Already supports BIP-329 JSONL, Nostr label sync, and animated QR (`bbqr` + `urtypes`).
   - Proposal: add QR export/import right next to file & Nostr label sync.
4. **Follow-up wallets**: Nunchuk, BlueWallet, Electrum, Specter, Liana.

## 9. Phased delivery & testing

- **Phase 1 — Mobile core & UI**:
  - BBQR `'U'`/`'J'` + `ur:bytes` label encode/decode, zip-bomb cap, `'labels'` scanner context.
  - Merge/dedup/conflict hardening (`SSLabelConflict`, `spendable: false` support, dry-run preview, Nostr toggle).
  - Reusable animated QR export modal wired into `export/labels.tsx` and scanner wired into `import/labels.tsx`.
  - Unit tests: round-trip BBQR & UR label encoding, zip-bomb rejection, Sparrow CSV / Bitcoin Safe JSONL fixtures, intra-payload dedup, smart merge, `spendable` conflict handling.
- **Phase 2 — Local CLI script**:
  - `tools/labels-to-qr/labels_to_qr.py` + `README.md` + pytest/unittest fixtures verifying BBQR output decodes cleanly in SatSigner.
- **Phase 3 — Website converter**:
  - `apps/website/labels/` + vendored libs + CSP headers in `apps/website/_headers` + privacy disclaimer + CLI script link.
  - Real-device scan test matrix: phone-to-phone, website-to-phone, terminal-to-phone at 5, 50, 200, and 500 labels.
- **Phase 4 — Upstream wallet PRs**:
  - Spec write-up + feature discussions/PRs for Sparrow and Bitcoin Safe.

## 10. Open questions to resolve before implementation

1. **Ark accounts**: Should v1 cover Bitcoin accounts only (`bip329`), or also extend to Ark account labels (`arkLabels` table)?
2. **Nostr sync default after QR import**: When an account already has Nostr label sync enabled, should QR-imported labels default to *local-only* (opt-in to Nostr) or follow the account's sync setting?
3. **Batch UX threshold**: At what frame count (e.g. > 40 frames) should export switch from one animated QR loop to explicit numbered batches (*Batch 1 of N*)?
4. **BBQR `'U'` vs dedicated `'L'`**: Use standard BBQR `'U'` immediately for v1 compatibility, and treat any future BBQR `'L'` type as an additive decoder alias?
5. **Encrypted QR**: Explicitly out of scope for v1 (assumes physical proximity between trusted devices); revisit only if users ask to print or relay label QRs through untrusted channels.
