# Features

## Core Bitcoin

- **Account types:** Single-signature, M-of-N multisig (`sortedmulti`), and watch-only accounts.
- **Script types:** P2PKH, P2SH-P2WPKH, P2WPKH, P2TR, P2WSH, P2SH-P2WSH, and P2SH.
- **Networks:** Mainnet, testnet, and signet.
- **Backends:** Electrum, Esplora, and Bitcoin Core RPC.
- **UTXO control:** Visual bubble charts, manual coin selection, and UTXO freezing/exclusion.
- **Transaction building:** Manual fee control, custom outputs, and pre-sign Sankey previews.
- **Fee bumping:** Replace-by-fee (RBF), transaction cancellation, and child-pays-for-parent (CPFP).
- **Message signing:** Sign and verify messages with wallet addresses.
- **Key sweep:** Sweep single private keys in WIF or BIP38 format.
- **BIP329 labels:** Label transactions, addresses, and UTXOs; import and export as JSON, JSONL, or CSV.

## Multi-signature & Air-gapped

- **PSBT workflow:** Import, sign, combine, and export per-cosigner PSBTs with threshold validation.
- **Transport:** Animated QR codes and NFC for offline signing.
- **Seed QR:** Scan and verify seed phrases via QR codes.
- **Fingerprint matching:** Verify cosigner key fingerprints against account descriptors.
- **Descriptors & keys:** Export and import output descriptors (with checksum validation) and xpub/ypub/zpub/vpub keys.

## Security & Privacy

- **Payjoin (BIP77 & BIP78):** Async Payjoin receive/send via Payjoin Dev Kit and BIP78 HTTPS send/receive, with automatic fallback to standard transactions.
- **Branta payee check:** Verify recipient payment details before sending.
- **Encryption at rest:** AES-256-CBC encrypted storage gated by PIN and device keystore.
- **Account passwords:** Optional per-account password protection.
- **Duress PIN:** Alternate PIN for duress scenarios.
- **Seed dropping:** Remove stored mnemonics after key extraction.
- **Network log:** Encrypted on-device log of network requests with search, filters, and CSV export.
- **No tracking:** Zero third-party analytics or telemetry.

## Visualization & Explorer

- **Charts:** UTXO bubble charts, Sankey transaction flows, balance history, fee-rate history, and difficulty charts.
- **Blockchain explorer:** Inspect blocks, transactions, and mempool statistics.
- **Converters:** Currency converter with historical fiat rates, energy converter, and time/block converter.

## Nostr

- **Label sync:** Encrypted BIP329 label sync over Nostr DMs with relay and trusted-device management.
- **Chat:** Private NIP-17 direct messages with optional proof-of-work and session support.
- **Feed:** Read, publish, and interact with Nostr notes, profiles, zaps, and Blossom media.
- **Calendar:** View and manage Nostr calendar events.
- **Remote signing:** NIP-46 bunker signer support.

## Layer 2 (Experimental)

- **Ark (experimental):** Board, send, receive, offboard, and manage unilateral exits via Bark.
- **eCash / Cashu (experimental):** Manage Cashu mints and send, receive, and melt/mint tokens.
- **Lightning / LND (experimental):** Connect to your own LND node via REST API to create and pay invoices.
