# Preliminary Report: Post-Quantum Signature Adoption in Satsigner

**Status**: Preliminary Report — Early Discussion Draft (not an implementation commitment)
**Date**: 2026-12-08 *(updated 2026-12-10)*
**Branch**: `feat/post-quantum-signatures` (PR #775)
**Scope**: `apps/mobile` (crypto adapters, account/key models, backup, transport). No consensus changes.

> This document exists to align on threat model, scope, cryptographic choices, and architecture **before** any production code. It is deliberately opinionated: §4 states a recommended default so the discussion refines one proposal instead of branching into four. Everything here is subject to change.

---

## 1. Purpose & Threat Model

secp256k1 (ECDSA and Schnorr) relies on the discrete logarithm problem, which Shor's algorithm breaks on a cryptographically relevant quantum computer (CRQC). Two risk horizons matter:

1. **Long-lived exposed public keys.** Outputs whose pubkey is already on-chain (P2PK, P2TR key-path outputs, and any reused P2PKH/P2WPKH/P2WSH) are exposed as soon as a CRQC exists. No attacker interaction is needed.
2. **Mempool-window attacks.** A fresh, unused hash-locked output (P2WPKH/P2WSH) hides the pubkey until spend time, leaving only the confirmation window exposed.

### 1.1 Scope: signatures, not confidentiality

This report covers **signatures**. That is a deliberate exclusion, not an oversight, and it needs a decision (see Q5):

| Surface | Primitive | Quantum exposure |
| --- | --- | --- |
| On-chain spending authority | secp256k1 ECDSA / Schnorr | Forgery, once a CRQC exists |
| Nostr DMs (`api/nostrNip446.ts`, `api/nostrGiftWrap.ts`) | secp256k1 ECDH + NIP-44 | **Harvest-now-decrypt-later: applies today** |
| NIP-46 remote signing | secp256k1 | Both |
| Cashu / ecash mint signatures | secp256k1 | Forgery |
| Ark, Lightning channels | secp256k1 | Forgeable, plus keyset commitment *(PQ Lightning prototype exists on SHRINCSnet via `py-pqln`, but BOLT 8 transport still needs a PQ KEM such as ML-KEM)* |

Harvest-now-decrypt-later (HNDL) is a *present* problem for recorded ciphertext; signature forgery needs a CRQC to exist. Anyone reviewing this doc will ask why chat and ecash confidentiality is excluded. The honest answer is "it is a separate, arguably more urgent workstream" — that answer belongs in the doc, and possibly its own report.

### 1.2 What this branch will NOT claim

PQ signing in this app does **not** protect against a local attacker with timing access to the device, and does not make an otherwise-secp256k1 wallet "quantum safe". Any user-facing copy must avoid implying otherwise (see §11.4).

---

## 2. Current Satsigner Baseline

| Area | Where (`apps/mobile/`) | Today |
| --- | --- | --- |
| On-chain wallet & signing | `api/bdk.ts`, `react-native-bdk-sdk@0.8.0` | secp256k1 ECDSA & Schnorr via BDK |
| Script types | `types/models/Script.ts` | `P2PKH`, `P2SH-P2WPKH`, `P2WPKH`, `P2TR`, `P2WSH`, `P2SH-P2WSH`, `P2SH` |
| Account & key models | `types/models/Account.ts` | `KeyMetaSchema`, `SecretSchema`, encrypted `Key.secret` |
| Watch-only / xpub import | `PolicyTypeSchema` (`watchonly`), `CreationTypeSchema.importExtendedPub`, `SecretSchema.extendedPublicKey` | Fully supported |
| Descriptors | `utils/descriptor.ts`, `descriptorChecksum.ts`, `getOutputDescriptorForKey.ts`, `multisigDescriptor.ts`, `qrExport.ts` | Native BDK descriptors, QR-exportable |
| Backup | `utils/keyBackup.ts`, `types/models/Backup.ts` | Versioned envelopes `v1 \| v2`; carries seed/WIF fields only |
| PSBT | `utils/psbt.ts`, `constants/btc.ts:44` (`MAX_PARTIAL_SIGNATURE_BYTES = 72`), `psbt.ts:1021` | Classical partial-sig bounds only |
| Message signing | `utils/bip137.ts`, `utils/bip322.ts` | secp256k1 ECDSA / Schnorr |
| Transport | `utils/ur.ts`, `utils/bbqr.ts`, `utils/psbtTransport.ts` | Animated QR (UR + BBQR) |
| Remote signing | `hooks/useNip46SessionManager.ts`, `services/nip46Sessions.ts` | NIP-46 bunker sessions |
| Local crypto | `utils/crypto.ts`, `storage/encrypted.ts`, `@noble/hashes`, `@noble/ciphers`, `react-native-quick-crypto` | Pure-JS noble + native quick-crypto |
| Native module pattern | `modules/ss-qr-scanner`, `modules/saf-save` | Local Expo modules when JS is insufficient |

---

## 3. The Architectural Blocker: PQ Keys Have No Public Derivation

**This is more likely to kill the feature than performance is, and it is the single biggest thing to resolve before choosing an algorithm.**

BIP-32 works because a parent *public* key plus a non-hardened tweak yields a child *public* key. Hash-based (SLH-DSA) and lattice (ML-DSA) keys are expanded from a seed by a one-way function: there is no public derivation, so **you cannot compute child pubkeys without the seed**.

That collides with how Satsigner works today:

| Feature | Depends on | Status under PQ keys |
| --- | --- | --- |
| Watch-only accounts | xpub + public derivation | **Impossible** as designed |
| `importExtendedPub` | same | **Impossible** |
| Descriptor sharing / QR export | BDK descriptors over xpubs | **No standard PQ xpub descriptor** (`shrincsnet/rust-miniscript-dev` prototypes explicit-key `mr()` descriptors only) |
| Multisig cosigners | pubkey exchange via descriptors | Requires pre-shared pubkey sets |
| Sweep / consolidate on a watch-only device | derives next address | **Impossible** |
| Account recovery from seed on a new device | re-derive addresses | Works, but by index range only |

Candidate workarounds, all with costs:

1. **Bounded pre-generated pubkey gap.** Ship N pubkeys (e.g. 200) in the "export" so watch-only and cosigners can follow. Costs: finite gap, larger payloads, and gap-limit UX failures when exceeded.
2. **Share the seed with the coordinator.** Kills watch-only's entire security model.
3. **Key-committing / publicly-derivable schemes.** None standardized for FIPS 204/205.
4. **Classical watch-only + PQ signing that does not affect derivation.** Only possible if PQ is a spend-authorization layer over a classical-derivation address — i.e. exactly what no Bitcoin consensus rule supports today.

Any on-chain PQ track must pick one of these and document the privacy and UX cost. The same non-tweakability constraint already showed up in practice in `ZeusLN/py-pqln`, which had to replace BOLT 3's EC-tweaked revocation keys with hash-preimage revocation leaves. This section should stay at the top of the doc until it is decided.

---

## 4. Recommended Default (for review)

1. **Track A (exposure audit)** — ship first. Mainnet-usable now, no new cryptography, no key management, no derivation question.
2. **Verify-only PQ** (§7.1) — build the adapter to *verify* PQ signatures so cosigners, servers, and future protocols can be understood, without producing any PQ signature ourselves. Cheapest path to real capability.
3. **PQ for backup integrity** (§7.3) — self-contained, testable, no on-chain story.
4. **Track B (PQ/hybrid signing) — prototype only**, keyed behind a dev flag, pending §8 and §10.
5. **Track C (on-chain, P2MR) — parked for production, unblocked for low-cost signet observation.** A public P2MR + SHRINCS signet (`SHRINCSnet`) and prototype `bdk-dev` / `rust-miniscript-dev` branches now exist (§6.3), so observing or spiking against a public signet no longer requires maintaining a forked node. Still do not fork `react-native-bdk-sdk` or ship P2MR to production until upstream `rust-bitcoin`/`bdk` support lands and consensus direction is clearer.
6. **Runtime boundary:** SLH-DSA may run in JS; **ML-DSA requires a native module before it is used for anything of value** (§10).

### 4.1 What we would have to be wrong about

- That no Bitcoin PQ signature soft fork lands in the next ~2 years (if one does, Track C moves up sharply — and a forked node may become necessary to participate).
- That users care about exposed-pubkey hygiene enough for Track A to be worth the UI (if not, Track A becomes a one-off warning and the branch loses its mainnet deliverable).
- That JS-level signing is acceptable for off-chain attestations (if our side-channel bar forbids it, Track B shrinks to verify-only plus remote signing).

### 4.2 Park/kill criteria

Park if, by the end of Phase 2: SLH-DSA-128s signing exceeds ~3 s on a mid-range Android device, or the watch-only workaround (§3) is judged unacceptable by design review. Kill if no consensus activity appears within 12 months *and* Track A is the only unblocked deliverable — in that case Track A becomes its own small PR and this branch closes.

---

## 5. Candidate Signature Schemes & Tradeoffs

### 5.1 SLH-DSA (FIPS 205 / SPHINCS+)
Stateless hash-based signatures; security reduces to hash preimage/collision resistance.

- **Pros**: most conservative assumption; stateless (safe across backup/restore, multi-device, crash/rollback); the scheme most often favored in conservative Bitcoin discussions; small public keys.
- **Cons**: signatures 7,856 B (`-128s`) to 17,088 B (`-128f`), ~120×–265× a 64-byte Schnorr sig; signing is slow, and Hermes has no JIT, so expect multi-second `-s` signing on mid-range Android.
- **Note**: SLH-DSA's alignment with Bitcoin PQ proposals is about *conservatism*, not about P2MR — P2MR itself is signature-agnostic (§6.3).

### 5.2 ML-DSA (FIPS 204 / Dilithium)
Module-lattice signatures (MLWE / MSIS).

- **Pros**: fast keygen/sign/verify; much smaller signatures than SLH-DSA (2,420 B at ML-DSA-44, 3,309 B at ML-DSA-65); broad NIST/industry adoption.
- **Cons**: younger structured-lattice assumptions; large public keys (1,312 B / 1,952 B); rejection sampling and polynomial arithmetic demand constant-time care that **pure JS cannot provide** (§10).
- **Note**: signing is randomized by default; a deterministic-mode policy decision is required.

### 5.3 Hybrid (secp256k1 + PQ)
Both signatures, both must verify.

- **Pros**: no security regression in either direction — the only scheme family where a broken new primitive does not immediately cost users funds; natural for off-chain attestations.
- **Cons**: two payloads, two verification paths, doubled size; not constructible on-chain without consensus support.

### 5.4 SHRINCS (stateful hash-based with stateless fallback — Bitcoin prototype)
Hash-based scheme proposed for Bitcoin's P2MR + SHRINCS + P-521 soft fork prototype (`SHRINCSnet`, 2026-12-08). Combines a compact stateful path (e.g., 660 B signatures for a depth-8 / 256-signature tree; 548–4,619 B across parameterizations; 49 B public keys) with a 5,777 B stateless fallback.

- **Pros**: hash-only security assumption; ~12× smaller than SLH-DSA-128s on the stateful path; already demonstrated end-to-end on SHRINCSnet for on-chain P2MR spends and full Lightning channels (`ZeusLN/py-pqln`: commitment/coop-close 504 vB, HTLC-success 479 vB, 2-input penalty 528 vB, CSV sweep 283 vB).
- **Cons**: unstandardized prototype (not NIST FIPS; consensus rules explicitly subject to change); stateful path still carries monotonic counter hazards — never sign twice with the same counter. Fits Lightning channels well (channels already require monotonic persisted state), but remains hazardous for general seed-restored, multi-device mobile wallets (§9.1).

### 5.5 Comparison

| Scheme | Pubkey | Sig | Mobile sign | Assumption | Standardized | On-chain today |
| --- | --- | --- | --- | --- | --- | --- |
| secp256k1 Schnorr *(baseline)* | 32 B | 64 B | < 1 ms | ECDLP *(quantum-broken)* | BIP-340 | Yes |
| ML-DSA-44 | 1,312 B | 2,420 B | Fast | Module lattices | FIPS 204 | No |
| ML-DSA-65 | 1,952 B | 3,309 B | Fast | Module lattices | FIPS 204 | No |
| SHRINCS *(stateful / fallback)* | 49 B | 548–4,619 B *(660 B typ.)* / 5,777 B | Fast–moderate | Hash-only | Prototype *(not FIPS)* | Custom signet (`SHRINCSnet`) only |
| SLH-DSA-SHA2-128s | 32 B | 7,856 B | Slow in JS | Hash-only | FIPS 205 | No |
| SLH-DSA-SHA2-128f | 32 B | 17,088 B | Moderate | Hash-only | FIPS 205 | No |
| Hybrid secp256k1 + PQ | 32 B + PQ | 64 B + PQ | PQ-bound | Combined | Emerging | No |

### 5.6 Cost of a signature, in vbytes and sats

One P2WPKH-style input, pubkey and signature both in the witness, excluding output/fee rounding (plus measured SHRINCS P2MR witness costs from SHRINCSnet for reference):

| Scheme | Input size | 5 sat/vB | 20 sat/vB | 100 sat/vB |
| --- | --- | --- | --- | --- |
| Schnorr | 68 vB | 340 | 1,360 | 6,800 |
| SHRINCS *(depth-8 stateful, P2MR CSV sweep measured)* | ~283 vB *(full tx)* | ~1,415 | ~5,660 | ~28,300 |
| ML-DSA-44 | ~1,001 vB | 5,005 | 20,020 | 100,100 |
| ML-DSA-65 | ~1,384 vB | 6,920 | 27,680 | 138,400 |
| SLH-DSA-128s | ~2,040 vB | 10,200 | 40,800 | 204,000 |
| SLH-DSA-128f | ~4,348 vB | 21,740 | 86,960 | 434,800 |

A 10-input ML-DSA-65 consolidation is ~13,840 vB. This is the table to show users before any "quantum-safe wallet" language is considered: PQ spending is a real fee decision, not a toggle.

### 5.7 Open on-chain mechanics (research question, not an assertion)

Whether PQ signatures are even *constructible* in Bitcoin consensus today is unresolved in this doc and decides the roadmap. Needs an owner to verify against actual policy rules:

- PQ witness elements exceed nothing in `MAX_STANDARD_TX_WEIGHT` (400,000 wu) for a handful of inputs, but standardness of unknown script types and relay policy is the real gate.
- Tapscript's 10,000-byte script limit and the 520-byte stack-element rule vs. multi-KB witness elements.
- Whether PQ multisig is expressible at all, and how cosigners round-trip descriptors.

---

## 6. Candidate Tracks

### 6.1 Track A — Quantum exposure audit & UTXO hygiene *(mainnet-ready, no new crypto)*
Pure classifier (`utils/quantumRisk.ts`) labelling UTXOs/addresses as **exposed** (reused address, P2TR key-path, P2PK) or **hash-protected** (unused P2WPKH/P2WSH/P2SH-P2WPKH), surfaced as badges, filters, and an optional guided sweep to fresh hash-protected outputs.

- **Note**: not literally "zero new crypto" — it is new *logic* over existing BDK data, and it needs spent-ness knowledge per output.
- **Tradeoff**: immediately useful on mainnet; does not add PQ signatures.

### 6.2 Track B — Off-chain PQ / hybrid signing *(mainnet-ready, prototype only)*
Adapter (`utils/pqCrypto.ts`) plus application to versioned message signing, cosigner attestation, and backup manifests.

- **Tradeoff**: real PQ key/storage/transport UX today; no on-chain protection.

### 6.3 Track C — On-chain pubkey-exposure mitigation & PQ leaves (P2MR / BIP-360) *(parked for production)*
**P2MR itself is not a PQ signature scheme.** BIP-360 (formerly **P2QRH**) removes the Taproot key path (`OP_2 <32-byte Merkle root>`, `tb1z…`), so no pubkey is ever revealed on-chain and spends are script-path only. It is signature-agnostic: a P2MR output spent with Schnorr is hash-protected at spend time, not quantum-safe; PQ security requires a PQ script leaf (such as SHRINCS on leaf version `0xc2` in the 2026-12-08 prototype).

- **Infrastructure reality (updated 2026-12-10)**: a public PQ-enabled custom signet now exists — **SHRINCSnet** (`shrincsnet.com`), running the `26-12-08-p2mr-shrincs-p521` soft fork prototype (P2MR + SHRINCS `0xc2` + P-521 `0xc4` + Tripwire), with public Electrum (`ssl://electrs.shrincsnet.com:50002`), Esplora/mempool (`mempool.shrincsnet.com/api`), and faucet. ZeusLN (`py-pqln`) has already demonstrated end-to-end P2MR + SHRINCS Lightning channels on it, with `rust-lightning` / `ldk-node` targeted next. Experimentation no longer requires operating our own forked node, though the consensus rules are unreviewed and explicitly unstable.
- **Upstream reality**: `shrincsnet/bdk-dev` (`feat/p2mr`) and `shrincsnet/rust-miniscript-dev` (`p2mr`, `mr()` descriptors) exist as prototypes, but `react-native-bdk-sdk@0.8.0` and upstream `rust-bitcoin`/`bdk` still cannot build, sign, or sync P2MR/PQ scripts. Adding `'P2MR'` to `ScriptVersionTypeSchema` would still produce a type our shipped BDK binding cannot honour. Production on-chain work still requires upstream `rust-bitcoin`/`bdk` plus a new native binding — not "isolate `api/bdk.ts`".
- **Consensus reality**: unactivated, contested, multi-year.

---

## 7. Underrated Options Worth Considering

### 7.1 Verify-only PQ
Accept, validate, and display PQ signatures from cosigners/servers; never produce one. No key management, no derivation problem, minimal surface. **Best cost/benefit on this list** and included in the recommended default.

### 7.2 Delegate PQ signing to a remote signer
Satsigner already ships NIP-46 (`hooks/useNip46SessionManager.ts`, `services/nip46Sessions.ts`). Offload PQ key operations to a bunker or a native signer, which removes the Hermes timing/performance question for signing entirely. Complements §10.

### 7.3 PQ for backup integrity only
Sign `utils/keyBackup.ts` manifests. Self-contained, testable, no on-chain story, no address derivation, and it demonstrates the adapter + storage + verification path end to end at low risk.

---

## 8. Domain Separation: No Roll-Your-Own

§9 rejects DIY Script schemes; the same bar applies to our own key derivation and message envelopes. Two rules:

1. **Use the standardized context string.** FIPS 204 and FIPS 205 both define a `ctx` parameter for domain separation. Use it instead of inventing a `pq-msg-v1` envelope.
2. **No custom derivation path without an ADR.** Deriving PQ keys from the existing BIP-39 seed (`HKDF`/`SHAKE`, domain-separated) preserves single-mnemonic UX, but it is an unstandardized key hierarchy that a future BIP may not reproduce. If we do it, it needs: an ADR recording the exact construction, an explicit version marker, a documented sunset/migration path, and a test that pins the vectors. Otherwise we ship a hierarchy nobody — including us in two years — can reconstruct.

Related decision: one mnemonic now protects two signature families. If either turns out weak, blast radius covers both. The compensating benefit (single backup) is real but should be stated, not assumed.

---

## 9. Rejected Approaches (and Why)

### 9.1 Stateful hash-based signatures (XMSS / LMS / HSS — RFC 8391, RFC 8554; caveat for SHRINCS)
Smaller signatures (~2.5 KB for XMSS/LMS; ~660 B for SHRINCS depth-8) and fast signing on hash-only assumptions. **Rejected for general mobile on-chain wallets**: one-time state must be monotonic; a single index reuse leaks the key catastrophically. Mobile wallets have seed recovery, backup/restore, multi-device use, duress wipes, and OS rollback/crash edge cases. Guaranteeing global one-time state across restores is not achievable.

- **Distinction for SHRINCS**: SHRINCS adds a 5,777 B stateless fallback and is being prototyped on SHRINCSnet for both on-chain P2MR and Lightning (`ZeusLN/py-pqln`). Lightning already requires monotonic persisted channel state (never sign two versions of one state), so SHRINCS's counter fits Lightning's persistence model in a way it does not fit stateless seed-restored mobile wallets. Revisit SHRINCS for on-chain or Lightning only if Bitcoin consensus converges on it and a safe recovery UX (e.g., stateless-fallback-only after restore) is specified.

### 9.2 FN-DSA (FALCON / FIPS 206) — deferred, not rejected
Smallest PQ signatures (~666 B) and compact keys (~897 B). **Deferred**: signing uses discrete Gaussian sampling over NTRU lattices with floating-point arithmetic, which is hard to do in constant time and fragile across heterogeneous mobile CPUs and JS engines; FIPS 206 is still draft, and audited mobile/native implementations lag. Revisit if Bitcoin consensus coalesces around it.

### 9.3 Code-based (CROSS, LESS, Wave), multivariate (UOV, MAYO), isogeny (SQIsign)
Diverse assumptions; MAYO/SQIsign have compact signatures. **Rejected for now**: still in NIST's additional-signatures evaluation, not standardized for deployment; recent breaks (SIKE, Rainbow) show the cost of early deployment; practical costs are extreme (tens-to-hundreds-of-KB public keys, or slow verify/sign) with zero Bitcoin or BDK support.

### 9.4 DIY one-time-signature schemes in current Script (Lamport / Winternitz)
Possible today without a soft fork via clever Script or covenant tricks. **Rejected**: massive script/witness sizes, non-standard relay policy, one-time-use footguns (address reuse, RBF, re-signing), no interoperability, unacceptable risk for a signer.

### 9.5 Silent migration of accounts, keys, or persisted server selection
**Rejected** per Satsigner's security policy. Any PQ capability must be explicit, opt-in, and versioned. Never silently migrate an existing account or swap a user's backend.

### 9.6 Unvetted pure-JS lattice signing for high-value keys
**Rejected as-is**, and the reason applies to how §5 might be read: rejecting FN-DSA on constant-time grounds while proposing pure-JS ML-DSA is inconsistent — Hermes offers no constant-time guarantee at all, and the noble libraries explicitly disclaim side-channel hardening. See §10.

---

## 10. Runtime Boundary & Constant-Time Policy

| Scheme in pure JS (Hermes) | Verdict |
| --- | --- |
| SLH-DSA verify | Fine |
| SLH-DSA sign | Acceptable for off-chain attestation; benchmark gates it |
| ML-DSA verify | Fine |
| ML-DSA sign | **Not acceptable for value-bearing use**; requires a native module |

Policy: **SLH-DSA may run in JS; ML-DSA signing ships only behind `apps/mobile/modules/ss-pq-crypto`** (same pattern as `ss-qr-scanner`), or via §7.2. If neither is ready, Track B is verify-only. This is a prerequisite, not a contingency.

Benchmark gate before any UX commitment: MTK/Exynos mid-range Android, cold and warm, `SLH-DSA-128s` and `-128f` sign and verify, reported as p50/p95.

Other policy decisions to record: randomized vs deterministic signing, nonce/RNG failure handling, and zeroing where JS permits.

---

## 11. Codebase Impact

### 11.1 Models
Optional PQ fields on `KeyMetaSchema`, with all private material inside the encrypted `Key.secret` blob. Strictly opt-in; never touch existing accounts.

### 11.2 Backup compatibility (do this before writing any PQ secret)
`types/models/Backup.ts` is a discriminated union of `v1 | v2`, and `utils/keyBackup.ts` carries only seed/WIF fields. Adding PQ secrets requires a **`v3`** (or strictly additive optional fields) plus one hard rule, enforced by a test: **an older build must reject a backup containing PQ fields, never silently drop them.** A silent drop is data loss that surfaces only at restore time, on a new device, with no funds.

### 11.3 Transport
Satsigner has both `utils/ur.ts` and `utils/bbqr.ts`. A 2.4–17 KB payload is workable as animated QR in principle, but the realistic answer for 17 KB is file export or a Nostr channel. Measure frames-per-second and total time for a 17 KB payload before designing UX around it. Keep classical limits strict (`MAX_PARTIAL_SIGNATURE_BYTES = 72` for classical inputs) and enforce exact per-algorithm lengths for PQ payloads.

### 11.4 UX honesty
Any "PQ-secured" badge on a wallet that still spends with secp256k1 is false assurance. Copy rules go in `apps/mobile/locales/*.json` now, while they are cheap: no "quantum safe", no "quantum proof"; say "public key not yet revealed" / "exposed public key" for Track A, and "post-quantum signature (off-chain)" for Track B.

### 11.5 Dependencies
Pick and pin one library with a written license + audit note (`@noble/post-quantum` MIT, consistent with the existing noble stack; RustCrypto; `liboqs` Apache-2.0), and a CI reproducibility rule. Swapping a crypto dependency later is painful; swapping a crypto *hierarchy* later is worse.

### 11.6 Verification
NIST ACVP / known-answer tests for FIPS 204/205 in `apps/mobile/tests/unit/utils/pqCrypto.test.ts`, plus derivation-vector tests, plus backup/restore and PIN-rekey round-trips (`storage/encrypted.ts`, `utils/pinRekey.ts`, duress wipe).

---

## 12. Phased Roadmap (with gates)

| Phase | Work | Exit gate |
| --- | --- | --- |
| 1 | Adapter + KATs + benchmarks (`utils/pqCrypto.ts`, `constants/pq.ts`) | Device p95 numbers recorded; scheme matrix re-scored against them |
| 2 | Storage, backup `v3`, PIN rekey, duress wipe round-trips | Old build rejects PQ backups (test); no silent drops |
| 3 | Watch-only / xpub workaround decision (§3) | Design review accepts or drops on-chain PQ |
| 4 | Track A (exposure audit + copy) | Ships independently of any PQ crypto |
| 5 | Verify-only PQ, then backup-integrity signing | No PQ private material produced on-device for value |
| 6 | Track B prototype behind dev flag | Side-channel + perf review sign-off |
| 7 | Track C | Parked for production until upstream `bdk` supports P2MR; optional read-only/signet spike against SHRINCSnet (`electrs.shrincsnet.com:50002` / `shrincsnet/bdk-dev`) now possible without self-hosting a fork |

---

## 13. Open Questions

1. **Do we ship the recommended default (§4) as-is**, or does on-chain PQ interest justify starting Track C immediately (with a maintained fork)?
2. **Primary algorithm**: SLH-DSA (conservative, slow) or ML-DSA (fast, native-gated) — or hybrid for off-chain only?
3. **Seed derivation**: derive PQ keys from the BIP-39 seed (single backup, unstandardized, ADR + sunset), or keep PQ keys isolated in their own backup envelope?
4. **Runtime**: accept JS SLH-DSA for off-chain attestation, or require the native module for both schemes?
5. **Confidentiality**: is HNDL for NIP-17/NIP-44 chat, ecash, and Lightning a separate report we should open now (§1.1)?

---

## 14. Decisions Log

| Date | Decision | Status |
| --- | --- | --- |
| 2026-12-08 | P2MR is an exposure mitigation, not a PQ signature scheme; Track C reclassified and parked | Proposed |
| 2026-12-08 | ML-DSA signing requires a native module; SLH-DSA may run in JS | Proposed |
| 2026-12-10 | SHRINCSnet + `ZeusLN/py-pqln` establish a public P2MR/SHRINCS signet and PQ Lightning reference; Track C remains parked for production until upstream BDK/consensus, and stateful signing remains rejected for seed-restored mobile wallets | Proposed |

---

## 15. References

- **PR #775 (this report)**: https://github.com/satsigner/satsigner/pull/775
- **Evan Kaloudis (ZeusLN) — First PQ Lightning channel (SHRINCS over P2MR on SHRINCSnet)** *(Nostr note, 2026-12-09)*: https://njump.me/nevent1qvzqqqqqqypzqtvcwwe9huka5c2pdpx5f40tw6h4nut80z993cmr4vt8rlh7apljqy88wumn8ghj7mn0wvhxcmmv9uq32amnwvaz7tmwdaehgu3wdau8gu3wv3jhvtcqyzxufa9zkvxm0ye76ustjavllkvpd2ft0vgytdvae9vvznr5hcsxqcj9fq3
- **`ZeusLN/py-pqln`** (MIT prototype Lightning channel with SHRINCS over P2MR; `rust-lightning` / `ldk-node` next): https://github.com/ZeusLN/py-pqln
- **Fully PQ P2MR-funded Lightning channel tx on SHRINCSnet**: https://mempool.shrincsnet.com/tx/34ac316985f2bac4bf160e0b2d741fdf0641e85b5b238d39ae637aa855ef40a3
- **SHRINCSnet** (public P2MR / SHRINCS / P-521 signet, explorer, Electrum `ssl://electrs.shrincsnet.com:50002`, faucet): https://shrincsnet.com
- **Delving Bitcoin — Design for a Bitcoin cryptography upgrade**: https://delvingbitcoin.org/t/design-for-a-bitcoin-cryptography-upgrade/3338
- **Prototype Rust/BDK forks for P2MR + SHRINCS**:
  - `shrincsnet/bdk-dev` (`feat/p2mr`): https://github.com/shrincsnet/bdk-dev/tree/feat/p2mr
  - `shrincsnet/rust-miniscript-dev` (`p2mr`, `mr()` descriptors): https://github.com/shrincsnet/rust-miniscript-dev/tree/p2mr
  - `shrincsnet/bitcoin-dev` (`26-12-08-p2mr-shrincs-p521`): https://github.com/shrincsnet/bitcoin-dev/tree/26-12-08-p2mr-shrincs-p521
