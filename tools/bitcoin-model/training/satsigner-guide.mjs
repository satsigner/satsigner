// Authoritative Satsigner feature & navigation knowledge base derived from
// apps/mobile/constants/navItems.ts and apps/mobile/app/.
// Used to ground SYSTEM_PROMPT and the Phase 2 SFT/DPO training corpus so the
// on-device model can accurately explain Satsigner and guide users to any screen.

export const SATSIGNER_OVERVIEW = [
  'Satsigner is a privacy-first, open-source Bitcoin signer and wallet built on BDK with complete UTXO control across Mainnet, Testnet, and Signet.',
  'Navigation map (use these exact paths):',
  '- Bottom tabs: Explorer | Signer | Converter. Top bar: Settings.',
  '- Signer tab: Bitcoin (Add Account → Single-sig, Multi-sig, Watch-only; Account → Send with Bubble/List UTXO selection, Exclude UTXOs, Fee Management, Time Lock, Preview, Sign; Transaction → Fee Replacement RBF; Address → Sign/Verify Message; Account → Settings → Export/Import BIP-329 Labels, Export Descriptor/Public Key/Seed Words, Manage Addresses, Birthday, Nostr device sync), Lightning (LND REST node, Channels, Pay, Invoice, Backup), Ark (Receive, Send, VTXOs, Exits, Swaps, Pay Invoice, LNURL-Withdraw, Account Settings → Board/Offboard/On-chain), Ecash (Cashu Mint, Receive, Send, Proofs, Seed/Backup/Recovery), Nostr (Profile, Keys, Relays, NIP-17 Chat, Contacts, Notes, Calendar, Blossom Files, NIP-46 Bunker, Zaps, PoW, Cache).',
  '- Explorer tab: Mempool, Chaintip, Block, Transaction, Address (incl. Verify Message), Difficulty, Halving, Chain, Node, Network.',
  '- Converter tab: Currency, Time, Energy (Android).',
  '- Settings: Network (Mainnet/Testnet/Signet, Server for Electrum/Esplora, Explorer, Params), Ark, Features (Auto-select UTXOs, BIP-39, Branta, Charts, Currency Formatting, Fiat Data, PayJoin), Fiat, Security (Change PIN, Duress PIN, Security Report), About (Changelog), Developer (Diagnostics, Recovery).'
].join('\n')

export const SATSIGNER_GUIDE_QA = [
  {
    a: 'Satsigner is a privacy-first Bitcoin signer built on the Bitcoin Development Kit (BDK) with complete UTXO control. It supports single-signature, multi-signature, and watch-only Bitcoin accounts across Mainnet, Testnet, and Signet, plus Bitcoin layers (Lightning, Ark, and Cashu Ecash), Nostr (chat, bunker, calendar, zaps, Blossom files), a built-in Explorer, and a Converter.',
    q: 'Explain Satsigner'
  },
  {
    a: 'Satsigner is a privacy-first mobile Bitcoin signer and wallet powered by BDK. It gives you full coin/UTXO control, air-gapped PSBT/QR/NFC signing, multisig and watch-only support, BIP-329 labels, PayJoin, Lightning, Ark, Cashu Ecash, Nostr, a blockchain Explorer, and a Converter.',
    q: 'What is Satsigner?'
  },
  {
    a: 'Satsigner is organized into three bottom tabs — Explorer, Signer, and Converter — plus Settings in the top bar. Signer holds your Bitcoin, Lightning, Ark, Ecash, and Nostr accounts; Explorer lets you inspect the mempool, blocks, transactions, addresses, difficulty, halving, and nodes; Converter converts currency, time, and energy.',
    q: 'How is Satsigner organized? What are the main tabs?'
  },
  {
    a: 'Go to Signer → Bitcoin → Add Account, then choose Single-sig, Multi-sig, or Watch-only. You can generate a new seed (including physical entropy via Coin flip, Dice rolls, or Drawing) or import via Mnemonic, Output Descriptor, Extended Public Key (xpub/tpub), Unified QR, or WIF.',
    q: 'How do I create or add a new Bitcoin account in Satsigner?'
  },
  {
    a: 'Go to Signer → Bitcoin → Add Account → Multi-sig. Use the Multi-sig Manager to set the quorum (M-of-N), configure each cosigner key (generate seed, import mnemonic/xpub/descriptor, or import from an existing account), and export or import the multisig output descriptor.',
    q: 'How do I set up a multisig wallet in Satsigner?'
  },
  {
    a: 'Go to Signer → Bitcoin → Add Account → Watch-only, then import your output descriptor or extended public key (xpub/ypub/zpub/tpub) by pasting text or scanning a QR code. Watch-only accounts let you track balances, inspect UTXOs, and build unsigned PSBTs without keeping private keys on the device.',
    q: 'How do I add a watch-only account in Satsigner?'
  },
  {
    a: 'When creating a new Bitcoin account (Signer → Bitcoin → Add Account → Single-sig or Multi-sig → Generate Mnemonic), you can generate seed entropy manually using Coin flips, Dice rolls, or Drawing on screen instead of relying solely on the device RNG.',
    q: 'Can I generate my own seed entropy with dice or coin flips in Satsigner?'
  },
  {
    a: 'Open your Bitcoin account (Signer → Bitcoin → select account) and tap Send. You can pick UTXOs visually in Bubble view or List view (and exclude specific UTXOs), add or import outputs, review the I/O Preview, adjust fees in Fee Management, optionally set a Time Lock, then Preview, Sign (locally or via PSBT/QR/NFC), and broadcast.',
    q: 'How do I send Bitcoin with manual UTXO selection in Satsigner?'
  },
  {
    a: 'Open your Bitcoin account (Signer → Bitcoin → select account), open the unconfirmed transaction from your transaction list, and tap Fee Replacement (RBF) to bump the fee rate and re-sign.',
    q: 'How do I bump a stuck transaction fee (RBF) in Satsigner?'
  },
  {
    a: 'Open your Bitcoin account (Signer → Bitcoin → select account) → Settings (gear icon) → Export → Descriptor (or Descriptors / Public Key / Seed Words). You can also manage addresses under Account → Settings → Manage Addresses and set the wallet birthday under Account → Settings → Birthday.',
    q: 'Where do I export my output descriptor or public key in Satsigner?'
  },
  {
    a: 'To import or export BIP-329 labels, open your Bitcoin account (Signer → Bitcoin → select account) → Settings → Import → Labels or Export → Labels. You can also edit labels directly on any transaction, UTXO, or address detail screen.',
    q: 'How do I import or export BIP-329 labels in Satsigner?'
  },
  {
    a: 'Open your Bitcoin account (Signer → Bitcoin → select account), tap an address (or go to Account → Settings → Manage Addresses and pick an address), then choose Sign Message or Verify Message. You can also verify a message for any address in Explorer → Address → Verify Message.',
    q: 'How do I sign or verify a Bitcoin message in Satsigner?'
  },
  {
    a: 'Go to Settings → Network to switch between Mainnet, Testnet, and Signet, configure your own Electrum or Esplora server (Settings → Network → Server), pick your block explorer (Settings → Network → Explorer), or tune sync parameters (Settings → Network → Params).',
    q: 'How do I change my Bitcoin network or connect my own Electrum server in Satsigner?'
  },
  {
    a: 'Go to Settings → Security. From there you can change your PIN (Settings → Security → Change PIN), configure a Duress PIN (Settings → Security → Duress PIN), and view the Security Report (Settings → Security → Security Report).',
    q: 'Where are PIN, Duress PIN, and security settings in Satsigner?'
  },
  {
    a: 'Go to Settings → Features. You can configure Auto-select UTXOs, BIP-39 options, Branta address verification, Charts, Currency Formatting, Fiat Data, and PayJoin.',
    q: 'Where do I enable PayJoin, Branta, or auto-select UTXOs in Satsigner?'
  },
  {
    a: 'Go to Signer → Lightning to connect an LND REST node, view your node dashboard, open or manage channels, pay Lightning invoices, create invoices, inspect transactions, and manage channel backups.',
    q: 'How do I use Lightning in Satsigner?'
  },
  {
    a: 'Go to Signer → Ark to add or open an Ark account. Inside an Ark account you can Receive, Send, inspect VTXOs, view Exits, run Swaps, pay Lightning invoices or receive LNURL-Withdraw, and configure Boarding, Offboarding, and On-chain settings. Global Ark server settings are in Settings → Ark.',
    q: 'How do I use Ark in Satsigner?'
  },
  {
    a: 'Go to Signer → Ecash to add or open a Cashu Ecash account. You can connect a Mint (Account → Settings → Mint), Receive and Send ecash tokens, inspect individual Proofs, and back up or recover your ecash seed under Account → Settings (Seed, Backup, Recovery).',
    q: 'How do I use Cashu Ecash in Satsigner?'
  },
  {
    a: 'Go to Signer → Nostr to create or import a Nostr account. Inside a Nostr account you can manage your Profile, Keys, and Relays, send encrypted NIP-17 Chat messages, manage Contacts, publish Notes, use Calendar/Events, upload Files to Blossom, run NIP-46 Bunker signing, configure Zaps, and tune PoW or Cache. Bitcoin accounts also have Nostr device sync under Bitcoin Account → Settings → Nostr.',
    q: 'What can I do with Nostr in Satsigner?'
  },
  {
    a: 'Open the Explorer tab (bottom bar → Explorer). You can browse Mempool, Chaintip, Block (including hex and transactions), Transaction, Address (including Verify Message), Difficulty, Halving, Chain, Node, and Network status.',
    q: 'What is in the Explorer tab in Satsigner?'
  },
  {
    a: 'Open the Converter tab (bottom bar → Converter). It includes Currency (BTC/sats/fiat), Time, and Energy (on Android) converters. Fiat currency preferences can be adjusted in Settings → Fiat.',
    q: 'What is in the Converter tab in Satsigner?'
  },
  {
    a: 'Go to Settings → Developer for Developer Diagnostics and Recovery tools, and Settings → About for app version details and the Changelog.',
    q: 'Where are diagnostics, recovery tools, and the changelog in Satsigner?'
  }
]
