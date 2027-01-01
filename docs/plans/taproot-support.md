# Plan: Complete Taproot (BIP-341 / BIP-342 / BIP-86 / BIP-371) Support

**Status**: draft
**Date**: 2026-04-17
**Scope**: Mobile app (`apps/mobile`) — key & descriptor handling, PSBT (BIP-371) signing & validation, multisig / Tapscript policy support, transaction decoding, UI & test coverage

## 1. Goal

Make Taproot (`P2TR`) a first-class, end-to-end supported script type across Satsigner with no broken edge cases, no silent fallbacks to SegWit v0, and full interoperability with external signers and desktop wallets (Sparrow, Coldcard, Jade, Keystone, SeedSigner, Bitcoin Core):

1. **Singlesig Taproot (BIP-86)**: correct key format handling (`xpub`/`tpub`, never SLIP-132 `vpub`), clean watch-only & seed/WIF/descriptor import/export, and full PSBT signing/validation/finalization via BIP-371 fields.
2. **Air-gapped & hardware signer PSBT workflows (BIP-371)**: account matching, local/SeedQR signing, signature validation, partial-signature extraction, and PSBT combining/finalization all work with `tapBip32Derivation`, `tapInternalKey`, `tapKeySig`, `tapLeafScript`, and `tapScriptSig` (not just SegWit v0 `bip32Derivation` / `partialSig`).
3. **Taproot Multisig**: replace the invalid `tr(sortedmulti(...))` descriptor code with spec-compliant Taproot multisig (`tr(NUMS, sortedmulti_a(k, ...))` per BIP-387, and evaluate MuSig2 `tr(musig(...))` per BIP-390 once `react-native-bdk-sdk` / `bdk_wallet` exposes it).
4. **Transaction inspection, explorer, and UI parity**: decode Taproot key-path and script-path witness items (Schnorr signatures, tapscript, control blocks, annex) in `TxDecoded`, expose `P2TR` consistently in UTXO filters/settings, and add end-to-end integration tests.

## 2. State of the world (verified in codebase)

### What already works

- **BDK singlesig BIP-86**: `mapScriptVersionToBipTemplate('P2TR')` maps to `DescriptorTemplate.Bip86` (`apps/mobile/api/bdk.ts`). Wallet creation, address generation (`bc1p...` / `tb1p...`), syncing, UTXO tracking, and BDK-native `signTransaction()` work for singlesig BIP-86 mnemonics and descriptors.
- **Address & script recognition**: `getScriptVersionType()` (`utils/address.ts`), `getScriptTypeFromOutputScript()` (`utils/bitcoin.ts`), `validateAddress()` (`utils/validation.ts`), `getScriptVersionFromDescriptor()` (`utils/descriptor.ts`), and `decodeCryptoOutputCbor()` (`utils/cryptoOutput.ts`, `TAG_TAPROOT = 409`) recognize P2TR.
- **WIF import**: compressed WIF supports `P2TR` (`utils/wif.ts`, producing `tr(<x-only>)` / `tr(<wif>)`).
- **Fee & vsize estimation**: `INPUT_SIZES.P2TR` (`{ base: 41, witness: 66 }`) and `OUTPUT_SIZES.P2TR` (`43`) are defined in `utils/transaction.ts`.
- **Message signing**: BIP-322 "simple" Taproot key-path sign & verify (`utils/bip322.ts`, `utils/message.ts`) is implemented and tested against official BIP-322 vectors.
- **Ark boarding**: P2TR inputs are accepted for Ark boarding (`constants/ark.ts`, `utils/arkBoardFunding.ts`, `utils/arkExitClaim.ts`).
- **UI selection (singlesig)**: `SSScriptVersionModal` includes `P2TR` for singlesig, with locale strings and `SSScriptDiagram`.

### Confirmed bugs & gaps

1. **Wrong extended public key format (`vpub` on mainnet for `P2TR`)**:
   - `utils/bitcoin.ts`: `getKeyFormatForScriptVersion('P2TR', 'bitcoin')` returns `'vpub'` (`NETWORK_KEY_FORMATS.bitcoin.vpub = 'vpub'`), using testnet version bytes `0x045f1cf6` even on mainnet.
   - `hooks/useKeySourceLabel.ts`: hardcodes `P2TR: Only vpub (same for all networks)` for both `dropSeedLabel` and `shareXpubLabel`.
   - BIP-86 intentionally does **not** define a SLIP-132 version prefix — Taproot extended keys use standard `xpub` (mainnet) and `tpub` (testnet/signet). `getPubkeyExportFormats('singlesig', 'P2TR')` already returns `['xpub']`, contradicting `getKeyFormatForScriptVersion` and `useKeySourceLabel`.
   - `tests/unit/utils/bip32.test.ts` even uses `zpub` inside mainnet `tr(...)` samples and `network-keys.test.ts` pins the broken `'vpub'` behavior.

2. **BIP-371 Taproot PSBT fields are completely unhandled in `utils/psbt.ts`**:
   - `extractPSBTDerivations()` only inspects `input.bip32Derivation`, ignoring `input.tapBip32Derivation`. Result: `findMatchingAccount()` fails to match Taproot PSBTs (breaks Nostr sign flow, QR scan routing, and `SSTransactionDetails`).
   - `signPSBTWithSeed()` only reads `input.bip32Derivation`, signs with an untweaked ECDSA signer, and inspects `input.partialSig?.[0]`. It cannot sign Taproot key-path (`tapInternalKey` + BIP-341 tweaked Schnorr signer) or script-path (`tapLeafScript` + `tapScriptSig`) inputs.
   - `validateSinglesigInput()` and `validateMultisigInput()` require `input.partialSig` (and `input.witnessScript` for multisig) and reject `input.tapKeySig` and `input.tapScriptSig`. Result: `SSSignatureDropdown` marks every externally signed Taproot PSBT as invalid.
   - `readPartiallySignedPsbt()`, `extractOriginalPsbt()`, `getCollectedSignerPubkeys()`, `extractIndividualSignedPsbts()`, `checkSignatureForPublicKey()`, `hasEnoughSignatures()`, and `findDerivedPublicKey()` all exclusively read/strip `partialSig` and `bip32Derivation`, ignoring `tapKeySig`, `tapScriptSig`, and `tapBip32Derivation`.
   - `usePSBTManagement.ts`: `hasPartialSigs` only checks `input.partialSig`.

3. **Invalid Taproot multisig descriptor (`tr(sortedmulti(...))`)**:
   - `api/bdk.ts` (line 348) and `.../settings/export/descriptors.tsx` (line 325) build `tr(sortedmulti(k,...))`.
   - `sortedmulti` uses `OP_CHECKMULTISIG`, which is **disabled in Tapscript (BIP-342)**, and `tr(...)` requires an internal key as its first argument. BDK and Bitcoin Core reject `tr(sortedmulti(...))`.
   - `SSScriptVersionModal` currently hides `P2TR` for `multisig` (`['P2SH', 'P2SH-P2WSH', 'P2WSH']`), while `api/bdk.ts` (`getDescriptorMultiSig`), `utils/bitcoin.ts` (`getMultisigDerivationPathFromScriptVersion` returns `86'/...` instead of `48'/...`), and `utils/validation.ts` (`validateDescriptorInternal` doesn't support `multi_a` / `sortedmulti_a` / `tr(KEY, TREE)`) are all incomplete or inconsistent.

4. **Descriptor validation & parsing gaps for Taproot**:
   - `utils/validation.ts`: `validateDescriptorInternal` regex only allows `multi|sortedmulti` and simple `tr(key)` — it rejects valid Taproot script-tree descriptors (`tr(KEY, {...})`, `tr(KEY, sortedmulti_a(...))`, `tr(KEY, pk(...))`, raw 64-hex x-only pubkeys, and `musig(...)`).
   - `utils/descriptor.ts`: `getImportedKeyDescriptor` / `parseJsonDescriptor` / `deriveChangeDescriptor` assume simple `/0/*` → `/1/*` substitution and single-key structure; multi-path `<0;1>` inside Taproot trees needs verification.
   - `utils/cryptoOutput.ts`: `TAG_TAPROOT` (`409`) currently encodes a single inner expression (`tr(${inner})`); verify handling of CBOR arrays / script trees if present in UR `crypto-output` exports from hardware signers.

5. **Transaction decoder (`utils/txDecoded.ts`)**:
   - `identifyWitnessItem()` has an explicit `// TODO: identify taproot witness items`.
   - Currently a 64-byte or 65-byte Schnorr signature falls through to `bitcoinjs.script.toASM(bytes)` (mis-decoding random signature bytes as garbage opcodes!) or generic `TxField.WitnessItem`.
   - Taproot control blocks (length `33 + 32*k`, first byte `& 0xfe === 0xc0`), Tapscript leaves, and Taproot annex (`0x50...`) are not identified.

6. **Address key derivation & export (`utils/key.ts`, `address/[addr]/index.tsx`)**:
   - Verify whether `address/[addr]/index.tsx` displays the internal (untweaked) key vs. BIP-341 tweaked output key / x-only public key for `P2TR` addresses, and ensure WIF export / copy clearly distinguishes internal key vs. tweaked key (especially when importing into external tools).
   - Verify `utils/bip39.ts` Electrum seed handling and account recovery (`discoverAccounts` / key derivation) for `P2TR`.

7. **Minor UI & filter gaps**:
   - `utils/utxoListUi.ts` (`UTXO_SCRIPT_FILTER_PAIRS`) omits `P2TR`, while `SSUtxoListControlsModal.tsx` renders `P2TR` separately — audit all script-version lists, badges, and fallback defaults across `apps/mobile/app/` and `apps/mobile/components/`.
   - `utils/transaction.ts`: `INPUT_SIZES.P2TR` assumes key-path spend (`66` witness bytes); multisig Tapscript spends (`sortedmulti_a`) have a larger witness (control block + script + `k` Schnorr signatures) and need dynamic estimation like `P2WSH`.
   - `utils/stonewall.ts` / `utils/utxo.ts`: verify Stonewall privacy coin-selection and fee/change sizing when inputs or recipient/change addresses are `P2TR` (and that decoy/change script types match the account's `P2TR` script type rather than defaulting to `P2WPKH`).

## 3. Detailed implementation plan

### Phase 1 — Fix singlesig BIP-86 correctness (key formats, derivation, UI labels)

1. **Fix `P2TR` extended key format (`utils/bitcoin.ts`, `hooks/useKeySourceLabel.ts`)**:
   - Change `formatMappings.P2TR` from `'vpub'` to `'xpub'` (which resolves to `'xpub'` on mainnet and `'tpub'` on testnet/signet via `NETWORK_KEY_FORMATS`).
   - Remove the erroneous `vpub` mainnet entry (`vpub_mainnet` / `NETWORK_KEY_FORMATS.bitcoin.vpub`) or keep `vpub` strictly for testnet/signet BIP-84.
   - Update `useKeySourceLabel.ts` so `P2TR` uses `xpub` on mainnet and `tpub` on testnet/signet (matching `getPubkeyExportFormats`).
   - Update `tests/unit/utils/network-keys.test.ts` and `tests/unit/utils/bip32.test.ts` to assert standard `xpub`/`tpub` for BIP-86.
2. **Audit singlesig creation, import, backup & export flows**:
   - Verify mnemonic generation, mnemonic import, WIF import, watch-only xpub import, and watch-only descriptor import (single & combined `<0;1>`) for `P2TR` on mainnet, testnet, and signet.
   - Verify encrypted backup & restore (`utils/keyBackup.ts`, `utils/recoverBackup.ts`) preserves `scriptVersion: 'P2TR'` and re-derives identical `bc1p`/`tb1p` addresses.
   - Verify `address/[addr]/index.tsx` key display for `P2TR`: show x-only internal pubkey (and optionally tweaked output key) clearly; ensure BIP-322 signing works directly from the address screen for mnemonic, descriptor, and WIF `P2TR` accounts.
3. **Audit Stonewall & UTXO controls**:
   - Verify `utils/stonewall.ts` and `utils/utxo.ts` use `P2TR` output/input weights and `P2TR` change/decoy script types when sending from a Taproot account.
   - Audit `SSUtxoListControlsModal` and any other script-version switches for `P2TR` parity.

### Phase 2 — Full BIP-371 Taproot PSBT support (`utils/psbt.ts` & signing hooks)

1. **Derivation extraction & account matching**:
   - Update `extractPSBTDerivations()` and `findDerivedPublicKey()` to read both `input.bip32Derivation` and `input.tapBip32Derivation` (handling 32-byte x-only pubkeys and leaf hashes).
   - Ensure `findMatchingAccount()` matches singlesig and multisig Taproot PSBTs (for QR scan, paste, file import, and Nostr sign requests).
2. **Local & SeedQR signing (`signPSBTWithSeed`)**:
   - Support Taproot key-path signing: detect `input.tapInternalKey` (or `witnessUtxo` P2TR script + `tapBip32Derivation` with empty leaf hashes), derive child key, apply BIP-341 key tweak (`tweakSigner`), and sign via `psbt.signInput()` producing `tapKeySig`.
   - Support Taproot script-path signing: when `tapBip32Derivation` has non-empty `leafHashes` (or `tapLeafScript` is present), sign with the untweaked x-only child key producing `tapScriptSig`.
   - Respect `passphrase` and network parameters where applicable.
3. **Validation, inspection & combining**:
   - Update `validateSinglesigInput()` to accept either valid `partialSig` (count === 1) **or** valid `tapKeySig` (64-byte `SIGHASH_DEFAULT` or 65-byte explicit sighash Schnorr signature) / `finalScriptWitness`.
   - Update `validateMultisigInput()` to support Tapscript multisig inputs (`tapLeafScript` + `tapScriptSig`, parsing `OP_CHECKSIG` / `OP_CHECKSIGADD` / `OP_NUMEQUAL` threshold) in addition to legacy/SegWit v0 `witnessScript` + `partialSig`.
   - Update `readPartiallySignedPsbt()`, `extractOriginalPsbt()` (also strip `tapKeySig` and `tapScriptSig`), `getCollectedSignerPubkeys()`, `extractIndividualSignedPsbts()`, `checkSignatureForPublicKey()`, `hasEnoughSignatures()`, and `usePSBTManagement.ts` (`hasPartialSigs`) to handle `tapKeySig` and `tapScriptSig`.
   - Verify `combinePsbts()` and `combineAndFinalizePsbts()` finalize Taproot key-path and script-path PSBTs cleanly with `bitcoinjs-lib` v7 (`initEccLib(ecc)` already initialized).
4. **Hardware / air-gapped signer interoperability**:
   - Verify PSBT export (UR `crypto-psbt`, BBQR, file, clipboard) and signed PSBT / raw tx re-import with Taproot PSBTs produced by BDK (`react-native-bdk-sdk` `0.9.0`) and external wallets (Sparrow, Coldcard, Jade, Keystone, SeedSigner).
   - Check `preparePayjoinPsbtForWalletSign()` (`utils/payjoinSign.ts`) and Payjoin send/receive flows with `P2TR` wallets.

### Phase 3 — Taproot Transaction Decoder (`utils/txDecoded.ts`)

1. **Fix `identifyWitnessItem()` and witness-stack context**:
   - Because Taproot witness interpretation depends on the full witness stack (and ideally the prevout script type when known, or stack shape when decoding a raw tx without prevouts), pass stack position & stack length into witness identification rather than classifying each item in isolation.
   - Recognize:
     - **Annex**: last item when stack has ≥ 2 items and item starts with `0x50`.
     - **Key-path Schnorr signature**: single witness item (after optional annex) of length 64 (`SIGHASH_DEFAULT`) or 65 (with valid BIP-341 sighash byte `0x01`, `0x02`, `0x03`, `0x81`, `0x82`, `0x83`). Prevent falling through to `bitcoinjs.script.toASM()`.
     - **Control block**: last item (before optional annex) when stack has ≥ 2 items, length is `33 + 32 * k` (`0 <= k <= 128`), and `(bytes[0] & 0xfe) === 0xc0` (leaf version `0xc0` for BIP-342 Tapscript). Decode leaf version, parity bit, 32-byte internal key, and Merkle path.
     - **Tapscript leaf**: second-to-last item (before control block & optional annex), decoded with Tapscript opcodes (`OP_CHECKSIGADD`, etc.).
     - **Script-path stack arguments**: 64/65-byte Schnorr signatures, empty items (`OP_0` for failed `CHECKSIGADD` slots), and data pushes.
2. **Add `TxField` entries and UI labels**:
   - Add dedicated `TxField` enum values (e.g. `WitnessItemSchnorrSignature`, `WitnessItemTapscript`, `WitnessItemControlBlock`, `WitnessItemAnnex`) and corresponding i18n strings in `apps/mobile/locales/`.
   - Expand `tests/unit/utils/txdecoded.test.ts` to assert decoded witness fields for both P2TR key-path and P2TR Tapscript multisig transactions.

### Phase 4 — Spec-compliant Taproot Multisig

> **Decision point before implementation**: choose the target Taproot multisig standard(s) and confirm BDK (`react-native-bdk-sdk` `0.9.0` / `bdk_wallet`) descriptor & signing support.

1. **Option A (near-term, broadly supported): BIP-387 Tapscript `sortedmulti_a`**
   - Descriptor form: `tr(<UNSPENDABLE_NUMS_KEY>,sortedmulti_a(k,[fp/48'/coin'/0'/3']xpub/<0;1>/*,...))` (or BIP-341 standard NUMS point `50929b74c1a04954b78b4b6035e97a5e078a5a0f28ec96d547bfee9ace803ac0`, matching Sparrow / Bitcoin Core / Liana conventions, or a deterministic unspendable internal key).
   - Derivation path: align with ecosystem convention (BIP-48 script type or BIP-86; document explicitly and verify interoperability with Sparrow & hardware signers).
   - Update `api/bdk.ts`, `.../settings/export/descriptors.tsx`, `utils/validation.ts` (support `multi_a` / `sortedmulti_a` and `tr(KEY, TREE)`), `utils/descriptor.ts`, `utils/transaction.ts` (accurate Tapscript multisig input vsize), and `SSScriptVersionModal.tsx` (enable `P2TR` for multisig once end-to-end verified).
   - Remove the invalid `tr(sortedmulti(...))` code immediately (even before full multisig Taproot ships, replace it with an explicit unsupported error rather than emitting an invalid descriptor).
2. **Option B (future / follow-up): BIP-390 MuSig2 (`tr(musig(...))`)**
   - Requires two-round interactive nonce exchange (Nostr / QR) and `bdk_wallet` / `rust-miniscript` MuSig2 support.
   - Track separately once `react-native-bdk-sdk` exposes MuSig2 descriptor and PSBT nonce/partial-sig APIs.

### Phase 5 — Verification & Test Suite

1. **Unit tests**:
   - `network-keys.test.ts` & `bip32.test.ts`: BIP-86 `xpub`/`tpub` formatting and derivation vectors (BIP-86 official test vectors).
   - `psbt.test.ts` & `psbtAccountMatch.test.ts`: BIP-371 `tapBip32Derivation` matching, Taproot key-path & script-path signing, `tapKeySig` / `tapScriptSig` validation, `extractOriginalPsbt`, `readPartiallySignedPsbt`, `combineAndFinalizePsbts`.
   - `validation.test.ts` & `descriptor.test.ts`: `tr(KEY)`, `tr(KEY, sortedmulti_a(...))`, `tr(KEY, {...})`, combined `<0;1>`, checksum validation, and rejection of invalid `tr(sortedmulti(...))`.
   - `txdecoded.test.ts`: P2TR key-path spend, P2TR Tapscript multisig spend, control block & annex decoding.
   - `transaction.test.ts`: vsize estimates for P2TR key-path and Tapscript multisig spends.
2. **Integration tests (signet / BDK)**:
   - Singlesig `P2TR` wallet creation → receive address matches BIP-86 vector → build PSBT → sign (BDK & external/SeedQR via `utils/psbt.ts`) → validate → finalize → verify transaction.
   - Watch-only `P2TR` descriptor & xpub import → build PSBT → external sign → import & broadcast.
   - Multisig `P2TR` (`sortedmulti_a`) creation → PSBT build → `m`-of-`n` cosigner signing → combine & finalize.
   - Backup & restore round-trip for `P2TR` accounts (mnemonic, WIF, watch-only).

## 4. Open questions

1. **Taproot multisig NUMS key & derivation path**: Should Satsigner use the BIP-341 standard NUMS point (`50929b74c1a04954b78b4b6035e97a5e078a5a0f28ec96d547bfee9ace803ac0`) or BIP-388 / Sparrow's convention for `tr(..., sortedmulti_a(...))`, and which derivation path should multisig Taproot cosigner keys default to?
2. **Legacy persisted `vpub` keys**: Did any existing `P2TR` accounts persist a `vpub`-prefixed extended public key in SQLite? If so, do we need a read-time normalizer (without mutating user server/network settings) so existing accounts keep working seamlessly?
3. **Scope of Taproot multisig in v1**: Should Phase 4 (`sortedmulti_a` multisig) ship in the same milestone as Phases 1–3 (singlesig + BIP-371 PSBT + decoder), or land as a follow-up PR after singlesig & BIP-371 PSBT are rock-solid?
4. **Payjoin with Taproot**: Confirm whether `react-native-payjoin` (`0.7.0`) supports P2TR sender/receiver inputs and outputs end-to-end on signet.
