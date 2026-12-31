# Satsigner

Privacy-first Bitcoin signer with complete UTXO control.

Built on the [Bitcoin Development Kit (BDK)](https://bitcoindevkit.org/), Satsigner supports single-signature, multi-signature, and watch-only accounts across mainnet, testnet, and signet, plus optional Lightning, Cashu eCash, Ark, and Nostr tools.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/satsigner/satsigner/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/satsigner/satsigner/actions/workflows/ci.yml)

## Screenshots

| See every sat                                                               | Build the transaction                                                                 | Sign together                                                              | One balance, every account                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| ![UTXO bubble chart](apps/mobile/zapstore/screenshots/01-see-every-sat.jpg) | ![Transaction builder](apps/mobile/zapstore/screenshots/02-build-the-transaction.jpg) | ![Multisig signing](apps/mobile/zapstore/screenshots/03-sign-together.jpg) | ![Account overview](apps/mobile/zapstore/screenshots/04-one-balance-every-account.jpg) |

## Download

Android pre-releases are published on [Zapstore](https://zapstore.dev/apps/com.satsigner.satsigner.dev) and attested by Satsigner's Nostr identity (`npub1dhfmwt3jtknnswe8tmh3cesnrwjxvsexu93tcps9yagfkn3n4epsa3d8yn`). See [SECURITY.md](SECURITY.md) for verification details.

## Main features

- Full UTXO control with bubble charts, Sankey previews, and manual input selection
- Single-signature, M-of-N multisig, and watch-only accounts across all standard script types
- Electrum, Esplora, and Bitcoin Core RPC backends
- Payjoin (BIP77 and BIP78), RBF/cancel/CPFP fee bumping, message signing, and WIF/BIP38 sweep
- Air-gapped PSBT signing over QR codes and NFC, plus BIP329 labels and encrypted Nostr label sync
- PIN encryption, per-account passwords, duress PIN, seed dropping, and an on-device network log
- Experimental support for Ark, Cashu eCash, and LND Lightning, plus Nostr chat, feed, and calendar

See [FEATURES.md](FEATURES.md) for the full list and [ABOUT.md](ABOUT.md) for design principles.

## Stack

- [Expo](https://expo.dev/) and [React Native](https://reactnative.dev/) with TypeScript
- [Bitcoin Development Kit](https://bitcoindevkit.org/) via [react-native-bdk-sdk](https://npmx.dev/package/react-native-bdk-sdk)
- [Payjoin](https://payjoin.org/) via [react-native-payjoin](https://www.npmjs.com/package/react-native-payjoin)
- [Cashu](https://cashu.space/) via [@cashu/cashu-ts](https://www.npmjs.com/package/@cashu/cashu-ts)
- [Ark](https://ark-protocol.org/) via [@secondts/bark-react-native](https://www.npmjs.com/package/@secondts/bark-react-native)
- [Nostr Development Kit](https://nostr-dev-kit.github.io/ndk/) and [nostr-tools](https://github.com/nbd-wtf/nostr-tools)

## Inspiration

- [Sparrow](https://github.com/sparrowwallet/sparrow) — native Bitcoin wallet and UTXO management
- [FullyNoded](https://github.com/Fonta1n3/FullyNoded) — iOS Bitcoin full node management
- [BitFeed](https://github.com/bitfeed-project/bitfeed) — Bitcoin block and transaction visualization
- [Mempool.space](https://github.com/mempool/mempool) — block explorer and mempool analytics
- [Zeus](https://github.com/ZeusLN/zeus) — mobile Lightning node management

## Links

- [Development guide](DEVELOPMENT.md)
- [Contributing](CONTRIBUTING.md) (also mirrored over [ngit](https://ngit.dev/); release tooling lives in [tools/release/README.md](tools/release/README.md))
- [Security policy](SECURITY.md)
- [Website](https://satsigner.com)
- [Issue tracker](https://github.com/satsigner/satsigner/issues)
- [Nostr](https://njump.me/npub1dhfmwt3jtknnswe8tmh3cesnrwjxvsexu93tcps9yagfkn3n4epsa3d8yn)
- [Matrix](https://matrix.to/#/%23satsigner-contributors%3Amatrix.org)

## License

MIT — see [LICENSE](LICENSE).
