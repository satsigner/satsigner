# Preliminary Report: Post-Quantum Signature Adoption in Satsigner

**Status**: Preliminary Report — Early Discussion Draft (not an implementation commitment)  
**Date**: 2026-12-08  
**Branch**: `feat/post-quantum-signatures`  
**Scope**: `apps/mobile` (crypto adapters, account/key models, transport, and optional experimental on-chain tracks)

> **Note:** This document is a starting point to align on scope, threat model, cryptographic choices, and architecture before writing production code. No consensus-level post-quantum signature opcode is currently active on Bitcoin mainnet; every option below is evaluated against what is safe and useful today versus what must remain strictly experimental.

---

## 1. Purpose & Threat Model

Bitcoin's secp256k1 (ECDSA and Schnorr) signatures rely on the discrete logarithm problem, which a cryptographically relevant quantum computer (CRQC) running Shor's algorithm could break. Two distinct risk horizons matter for Satsigner:

1. **Long-lived exposed public keys**: Outputs whose raw public keys are already visible on-chain (P2PK, P2TR key-path outputs, and any reused P2PKH/P2WPKH/P2WSH address) are vulnerable as soon as a CRQC exists — even without mempool interception.
2. **Mempool-window attacks**: Fresh hash-locked outputs (unused P2WPKH / P2WSH) hide the public key behind SHA-256/RIPEMD-160 until spend time, leaving only the confirmation window exposed — unless a CRQC becomes fast enough to derive a private key during mempool transit.

This preliminary report maps the design space for Satsigner across **signature schemes**, **product surfaces**, **approaches we should explicitly avoid**, and **codebase touchpoints**.

---

## 2. Current Satsigner Baseline

| Area | Where (`apps/mobile/`) | Today |
| --- | --- | --- |
| On-chain wallet & signing | `api/bdk.ts`, `react-native-bdk-sdk` | secp256k1 ECDSA & Schnorr via BDK |
| Script types | `types/models/Script.ts` | `P2PKH`, `P2SH-P2WPKH`, `P2WPKH`, `P2TR`, `P2WSH`, `P2SH-P2WSH`, `P2SH` |
| Account & key models | `types/models/Account.ts` | `KeyMetaSchema`, `SecretSchema` (encrypted `Key.secret` blob) |
| PSBT handling & limits | `utils/psbt.ts`, `constants/btc.ts`, `utils/psbtTransport.ts` | Classical partial sig bounds (`MAX_PARTIAL_SIGNATURE_BYTES`), `@ngraveio/bc-ur` animated QR |
| Message signing | `utils/bip137.ts`, `utils/bip322.ts` | secp256k1 ECDSA / Schnorr |
| Cosigner & Nostr | `services/cosignerSignatures.ts`, `api/nostr.ts` | secp256k1 / NIP-17 / NIP-46 |
| Local crypto & storage | `utils/crypto.ts`, `storage/encrypted.ts`, `utils/pinRekey.ts`, `utils/keyBackup.ts` | `react-native-quick-crypto`, `@noble/hashes`, `@noble/ciphers`, `expo-secure-store` |
| Native module pattern | `modules/ss-qr-scanner`, `modules/saf-save` | Local Expo native modules when JS/Hermes is insufficient |

---

## 3. Candidate Signature Schemes & Tradeoffs

### 3.1 SLH-DSA (FIPS 205 / SPHINCS+)
Stateless hash-based signatures built solely on symmetric hash security (SHA-2 or SHAKE).

- **Pros**:
  - Most conservative security assumption (no structured lattice or algebraic assumptions; essentially reduces to hash preimage/collision resistance).
  - Stateless — safe under backup/restore, multi-device usage, and crashes.
  - Strongest alignment with leading Bitcoin post-quantum discussions (e.g., hash-based proposals paired with BIP-360 / P2MR).
  - Parameterized for size vs speed (`-128s` for smaller signatures, `-128f` for faster signing).
- **Cons**:
  - Large signatures: ~7.8 KB (`SLH-DSA-SHA2-128s`) to ~17 KB (`SLH-DSA-SHA2-128f`), roughly 120×–265× larger than 64-byte Schnorr.
  - Signing is noticeably slower on mobile CPUs, especially in pure JS/Hermes for `-s` variants.
- **Best fit**: Long-term high-assurance signing, conservative Bitcoin-aligned experimentation, and off-chain attestations where signature size is tolerable.

### 3.2 ML-DSA (FIPS 204 / CRYSTALS-Dilithium)
Module-lattice-based signatures (MLWE / MSIS assumptions).

- **Pros**:
  - Fast keygen, signing, and verification — comfortable on mobile hardware.
  - Smaller signatures than SLH-DSA: ~2.4 KB (`ML-DSA-44`) to ~3.3 KB (`ML-DSA-65`).
  - Broad NIST and industry adoption; well-studied implementations exist (`@noble/post-quantum`, Rust `ml-dsa`, `liboqs`).
- **Cons**:
  - Relies on structured lattice assumptions (younger than hash-based security).
  - Public keys are large (~1.3 KB for ML-DSA-44, ~1.95 KB for ML-DSA-65 vs 32 B for SLH-DSA-128s).
  - Rejection-sampling / polynomial arithmetic requires constant-time care to avoid timing side channels on mobile devices.
- **Best fit**: Interactive / bandwidth-sensitive flows (animated QR, cosigner PSBT attestation, message signing) where speed and moderate signature size matter.

### 3.3 Hybrid (secp256k1 + PQ)
Combines a classical secp256k1 signature with a PQ signature (SLH-DSA or ML-DSA); verification requires both to succeed.

- **Pros**:
  - **No security regression**: If a newly standardized PQ scheme or its implementation is broken, classical secp256k1 security still holds; if a CRQC breaks secp256k1, the PQ half still holds.
  - Natural bridge for off-chain protocols (message signing, cosigner verification, backup authentication) without asking users to bet exclusively on a single new primitive.
- **Cons**:
  - Carries both key/signature payloads and dual verification paths.
  - Not directly applicable to on-chain Bitcoin scripts unless the target soft-fork explicitly defines hybrid verification.

### Summary Comparison

| Scheme | Pubkey Size | Sig Size | Mobile Sign Speed | Assumption Class | Standardized | Bitcoin Ecosystem Alignment |
| --- | --- | --- | --- | --- | --- | --- |
| **secp256k1 Schnorr** *(baseline)* | 32 B | 64 B | < 1 ms | ECDLP *(quantum-broken)* | BIP-340 | Native mainnet |
| **SLH-DSA-128s** | 32 B | 7,856 B | Slow (100s ms–sec in JS) | Hash-only *(most conservative)* | NIST FIPS 205 | High (favored in conservative PQ proposals) |
| **SLH-DSA-128f** | 32 B | 17,088 B | Moderate | Hash-only | NIST FIPS 205 | High |
| **ML-DSA-44** | 1,312 B | 2,420 B | Fast | Module lattices | NIST FIPS 204 | Medium (debated due to pubkey size & assumptions) |
| **ML-DSA-65** | 1,952 B | 3,309 B | Fast | Module lattices | NIST FIPS 204 | Medium |
| **Hybrid (secp256k1 + PQ)** | 32 B + PQ | 64 B + PQ | PQ-bound | Combined | Emerging (IETF/NIST) | High for off-chain / transitional use |

---

## 4. Target Surface Options (Where PQ Could Live)

These tracks are modular and can be prioritized independently:

### Track A — Quantum Exposure Audit & UTXO Hygiene *(Mainnet-ready today, zero new crypto)*
- Pure classifier (`utils/quantumRisk.ts`) labeling UTXOs and addresses by public-key exposure:
  - **Exposed**: reused addresses (pubkey revealed by a prior spend), P2TR key-path outputs, legacy P2PK.
  - **Hash-protected**: unspent, unused P2WPKH / P2WSH / P2PKH / P2SH-P2WPKH.
- Surface exposure badges/filters in UTXO lists and an optional guided sweep to fresh hash-protected outputs.
- **Tradeoff**: Immediately useful to mainnet users today with zero consensus dependency or library bloat, but does not by itself add PQ signatures.

### Track B — Off-Chain PQ / Hybrid Signing *(Mainnet-ready today)*
- Add a clean PQ crypto adapter (`utils/pqCrypto.ts`) supporting SLH-DSA, ML-DSA, and hybrid secp256k1+PQ.
- Apply to off-chain surfaces:
  - Versioned PQ/hybrid message signing (alongside `utils/bip322.ts`).
  - Optional PQ/hybrid attestation for cosigner PSBT exchange (`services/cosignerSignatures.ts`) or Nostr-relayed signing requests.
  - Optional PQ-signed wallet backup manifests.
- **Tradeoff**: Ships real PQ signing UX, storage, key derivation, and QR/transport handling now without waiting on Bitcoin consensus; however, off-chain PQ signatures do not protect on-chain UTXOs from a CRQC.

### Track C — Experimental On-Chain PQ / BIP-360 (P2MR) *(Signet/Regtest-gated)*
- Track BIP-360 (Pay-to-Merkle-Root / key-path-less Taproot) and emerging PQ witness script proposals.
- Keep `api/bdk.ts` isolated; introduce a dedicated experimental adapter (`api/pqWallet.ts`) gated strictly to `signet` / `regtest` with an explicit opt-in flag until `rust-bitcoin` / `bdk` and Bitcoin consensus stabilize.
- **Tradeoff**: Positions Satsigner early for Bitcoin's actual on-chain PQ transition, but carries high churn risk while BIPs and upstream `bdk` bindings are still evolving.

### Track D — Deterministic PQ Key Derivation from Existing BIP-39 Seed
- Derive PQ keypairs deterministically from the existing BIP-39 seed via domain-separated HKDF/SHAKE (`derivePqKeypair(seed, algorithm, path)`), so users do not have to manage a second paper backup.
- **Tradeoff**: Preserves single-mnemonic UX, but ties PQ key entropy to the existing seed (and requires strict domain separation plus standardized derivation paths once a Bitcoin PQ BIP defines them — meaning early paths may need versioning).

---

## 5. Less Popular / Rejected Approaches (and Why Not to Pursue Them)

### 5.1 Stateful Hash-Based Signatures (XMSS / LMS / HSS — RFC 8391, RFC 8554)
- **Why people consider them**: Pure hash-based assumptions with much smaller signatures (~2.5 KB) and faster signing than SLH-DSA.
- **Why Satsigner should NOT pursue them**: Stateful schemes require monotonically incrementing a leaf index on every signature. **Reusing an index even once catastrophically leaks the private key.** In a mobile wallet with seed-phrase recovery, encrypted backup/restore, multi-device setups, and OS-level crash/rollback edge cases, guaranteeing global one-time state across restores is fundamentally unsafe.

### 5.2 FN-DSA (FALCON / FIPS 206)
- **Why people consider it**: Smallest post-quantum signatures (~666 B) and compact public keys (~897 B), making it superficially attractive for Bitcoin blockspace and QR codes.
- **Why Satsigner should NOT pursue it (for now)**:
  - Signing depends on discrete Gaussian sampling over NTRU lattices using floating-point arithmetic, which is notoriously difficult to implement in constant time and fragile across heterogeneous mobile CPUs / JS engines (Hermes).
  - Final NIST FIPS 206 standardization and audited, battle-tested mobile/JS/Rust libraries lag behind ML-DSA and SLH-DSA.
  - Re-evaluate only if Bitcoin consensus coalesces around FN-DSA and audited native constant-time implementations mature.

### 5.3 Code-Based (CROSS, LESS, Wave), Multivariate (UOV, MAYO), & Isogeny-Based (SQIsign)
- **Why people consider them**: Diverse hardness assumptions; SQIsign and MAYO offer very compact signatures.
- **Why Satsigner should NOT pursue them**:
  - Still in NIST's additional-signatures evaluation pipeline; not standardized for general deployment.
  - Higher cryptanalytic risk (recent breaks of SIKE and Rainbow underscore the danger of early deployment).
  - Severe practical tradeoffs: huge public keys (tens to hundreds of KB for UOV/MAYO) or slow verification/signing (SQIsign), with zero Bitcoin ecosystem or BDK support.

### 5.4 Roll-Your-Own / One-Time Script Schemes (Lamport / Winternitz OTS in Current Bitcoin Script)
- **Why people consider them**: Can be experimented with on Bitcoin today via clever Script constructions or covenant/BitVM-style tricks without waiting for a soft fork.
- **Why Satsigner should NOT pursue them**:
  - Massive script/witness sizes and non-standard relay/mempool policy issues.
  - One-time-use footguns (accidental address reuse or RBF/re-signing pitfalls can compromise funds).
  - No wallet interoperability or BDK support; unacceptable complexity and risk for a general-purpose signer.

### 5.5 Silent Auto-Migration of Existing Accounts, Keys, or Servers
- **Why Satsigner must NOT do this**: Consistent with Satsigner's security policy, never silently migrate existing accounts, descriptors, or persisted server selections on upgrade. Any PQ capability must be explicitly opt-in and clearly versioned.

### 5.6 Shipping High-Value Mainnet Lattice Signing in Pure JS Without Native Evaluation
- **Why to be cautious**: `@noble/post-quantum` is ideal for prototyping, verification, and hash-based schemes, and runs cleanly in both Hermes and Jest. However, before using ML-DSA for high-value mainnet signing, we should benchmark and evaluate a constant-time native module (`apps/mobile/modules/ss-pq-crypto`) to mitigate JS/JIT timing side channels and mobile CPU latency (especially for SLH-DSA).

---

## 6. Architecture & Codebase Impact (Preview)

If we proceed after discussion, the cleanest architecture keeps complexity at the adapter boundary:

1. **Crypto Adapter**: `apps/mobile/utils/pqCrypto.ts` + `apps/mobile/constants/pq.ts`
   - Versioned algorithm registry (no magic strings/numbers).
   - Start with `@noble/post-quantum` (consistent with existing `@noble/hashes` and `@noble/ciphers`); optionally swap signing backend to an Expo native module (`apps/mobile/modules/ss-pq-crypto`) if benchmarks or side-channel requirements warrant it.
   - NIST FIPS 204/205 Known-Answer Tests (KATs) in `apps/mobile/tests/unit/utils/pqCrypto.test.ts`.
2. **Data Model & Encrypted Storage**:
   - Optional PQ metadata on `KeyMetaSchema` and encrypted secret fields inside `SecretSchema` (`apps/mobile/types/models/Account.ts`).
   - Verify round-trips through `storage/encrypted.ts`, `utils/pinRekey.ts`, duress wipe, and `utils/keyBackup.ts`.
   - Extend `ScriptVersionTypeSchema` (`apps/mobile/types/models/Script.ts`) only if Track C is selected.
3. **Transport & Size Audits**:
   - Audit `@ngraveio/bc-ur` animated QR chunking (`utils/psbtTransport.ts`) for 2.4–17 KB payloads (static QRs cannot carry PQ signatures).
   - Keep classical `MAX_PARTIAL_SIGNATURE_BYTES` strict for classical inputs; enforce exact per-algorithm lengths for PQ payloads.
   - Check SQLite / MMKV size behavior if persisting PQ signatures.
4. **Security Invariants**:
   - Strict domain separation between BIP-32 classical keys and PQ keys derived from the same mnemonic.
   - Zero sensitive PQ key material in logs, dev console (`storage/devConsoleLog.ts`), or unencrypted MMKV.
   - Strict length and algorithm validation at every external boundary (QR, paste, Nostr, PSBT import).

---

## 7. Indicative Phased Roadmap (Pending Decisions)

1. **Phase 1 — Crypto Adapter & Benchmarks**: Add PQ adapter, KAT unit tests, and Hermes vs Android device benchmarks.
2. **Phase 2 — Storage & Backup Compatibility**: Opt-in schema extensions, PIN re-keying, duress wipe, and backup/restore round-trip tests.
3. **Phase 3 — Transport & Size Handling**: Animated QR chunking and payload boundary validation for PQ-sized artifacts.
4. **Phase 4 — Selected Track(s)**: Implement Track A, B, and/or C based on consensus from this discussion.
5. **Phase 5 — Security Audit & Verification**: Full `pnpm run check`, `pnpm run test`, side-channel/logging audit, and device QA.

---

## 8. Open Questions for Discussion

1. **Which track(s) should come first?**
   - Ship **Track A** (quantum exposure audit) first as a low-risk mainnet win?
   - Pair it with **Track B** (off-chain PQ/hybrid signing) to exercise keys/storage/QR end-to-end?
   - Start **Track C** (signet/regtest BIP-360 / P2MR) in parallel, or wait for upstream `rust-bitcoin` / `bdk` support?
2. **Primary algorithm choice**: Start with **SLH-DSA** (most conservative, Bitcoin-aligned, larger/slower), **ML-DSA** (faster/smaller, lattice assumptions), or **Hybrid (secp256k1 + PQ)** from day one?
3. **Seed derivation**: Derive PQ keys deterministically from the existing BIP-39 mnemonic (single backup, versioned path until a BIP standardizes it), or keep PQ keys isolated?
4. **Runtime boundary**: Is pure JS (`@noble/post-quantum`) acceptable for Phase 1–2, or should we plan a Rust/C Expo native module (`apps/mobile/modules/ss-pq-crypto`) upfront?
