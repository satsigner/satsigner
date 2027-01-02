// Curated, reviewed conceptual knowledge used to ground the on-device model.
// Every entry is plain-language Q&A so the model can answer offline questions
// about Bitcoin, Lightning, Ark, Cashu ecash, Nostr, and post-quantum cryptography
// without calling any tool or network service.

export const KNOWLEDGE_DOMAINS = [
  'bitcoin',
  'lightning',
  'ark',
  'cashu',
  'nostr',
  'chain_analysis',
  'post_quantum'
]

export const DOMAIN_KNOWLEDGE_QA = [
  // Bitcoin fundamentals
  {
    a: "BIP-39 turns entropy into a mnemonic seed phrase; BIP-32 derives hierarchical keys from that seed; BIP-84 defines the standard native SegWit P2WPKH path m/84'/0'/0' and BIP-86 defines the Taproot path m/86'/0'/0'. One backup therefore recovers every account derived from those paths.",
    domain: 'bitcoin',
    q: 'How do BIP-32, BIP-39, BIP-84, and BIP-86 work together?'
  },
  {
    a: 'SegWit (BIP-141) moves witness signatures out of the base transaction, fixing malleability and lowering fees, and native SegWit addresses use bech32 (bc1q...). Taproot (BIP-341/342) uses Schnorr signatures, key-path or script-path spending, and bech32m addresses (bc1p...), improving privacy and multisig efficiency.',
    domain: 'bitcoin',
    q: 'What is the difference between SegWit and Taproot addresses?'
  },
  {
    a: 'Schnorr signatures (BIP-340) are shorter and linear, which enables MuSig2: multiple keys combine into a single aggregate public key and one signature that looks like an ordinary single-sig Taproot spend. That makes multisig cheaper and more private on-chain.',
    domain: 'bitcoin',
    q: 'Why do Schnorr signatures and MuSig2 matter for Taproot multisig?'
  },
  {
    a: 'A PSBT (BIP-174) is an unsigned transaction with explicit metadata that moves between wallets and signers. Roles are creator, updater, signer, finalizer, and extractor; the hardware signer verifies outputs and fees before returning partial signatures, so keys never touch the online wallet.',
    domain: 'bitcoin',
    q: 'How does a PSBT coordinate between a wallet and a hardware signer?'
  },
  {
    a: 'An output descriptor describes how scripts and keys are derived (for example wpkh, tr, or wsh(sortedmulti(...))), while Miniscript is a structured subset of Script that expresses policies like 2-of-3 with timelocks in a form wallets can analyze, compose, and estimate fees for safely.',
    domain: 'bitcoin',
    q: 'What do multisig descriptors and Miniscript add over raw scripts?'
  },
  {
    a: 'Bitcoin timelocks use nLockTime and BIP-68 relative locktime plus the opcodes OP_CHECKLOCKTIMEVERIFY (CLTV, absolute height/time) and OP_CHECKSEQUENCEVERIFY (CSV, relative age). They enable recovery paths, inheritance vaults, and delayed spending conditions in descriptors.',
    domain: 'bitcoin',
    q: 'How do Bitcoin timelocks and recovery paths work?'
  },
  {
    a: 'CoinJoin mixes inputs from several users into one transaction so chain analysts cannot tell which output belongs to whom; WabiSabi is a coordinator protocol that uses blind credentials for amount privacy. It reduces common-input ownership links but does not make on-chain history disappear.',
    domain: 'bitcoin',
    q: 'What is CoinJoin and WabiSabi?'
  },
  {
    a: 'RBF (BIP-125) replaces an unconfirmed transaction with a higher-fee version spending the same inputs. CPFP attaches a high-fee child that spends an unconfirmed parent output, giving miners an incentive to confirm both together. Use CPFP when the sender did not signal RBF or you are the receiver.',
    domain: 'bitcoin',
    q: 'When should I use RBF versus CPFP?'
  },
  {
    a: 'An Electrum or Esplora server tells your wallet which addresses have history, so it learns your whole address set. Running your own node and server (or a private backend) avoids leaking that mapping to a third party; switching servers changes who sees your addresses.',
    domain: 'bitcoin',
    q: 'Why does my Electrum or Esplora server choice affect privacy?'
  },
  {
    a: 'Difficulty retargets about every 2,016 blocks to keep blocks near ten minutes, and the subsidy halves every 210,000 blocks. Together they enforce the 21 million BTC supply cap and a predictable issuance schedule.',
    domain: 'bitcoin',
    q: 'How do Bitcoin difficulty adjustment and the halving work?'
  },
  {
    a: 'Sighash flags choose which parts of a transaction a signature commits to (for example SIGHASH_ALL, NONE, SINGLE, and the Taproot default SIGHASH_DEFAULT). Wallets normally use ALL or DEFAULT; exotic flags can let others change parts of the transaction, so expect warnings before signing.',
    domain: 'bitcoin',
    q: 'What are Bitcoin sighash types and why do they matter when signing?'
  },
  {
    a: 'Coin selection decides which UTXOs fund a payment and how much change is created. Good wallet selection avoids linking unrelated coin histories, limits toxic change, and consolidates only when fees are low and the coins belong to the same privacy cluster.',
    domain: 'bitcoin',
    q: 'What is coin selection and how does it affect my wallet privacy?'
  },
  {
    a: 'A transaction is only final once confirmed in a block; the mempool is a relay waiting room and unconfirmed spending can be replaced or dropped. More confirmations make reorg reversal exponentially less likely, so large payments wait for multiple blocks.',
    domain: 'bitcoin',
    q: 'What is the difference between mempool acceptance and on-chain finality?'
  },

  // Lightning
  {
    a: 'Lightning is a Layer-2 protocol that opens payment channels with on-chain transactions and then moves sats off-chain by updating channel balances. Payments settle in milliseconds with low fees, but the channel capacity is locked until a cooperative or force close returns funds on-chain.',
    domain: 'lightning',
    q: 'What is Lightning and how does it relate to Bitcoin?'
  },
  {
    a: 'An HTLC (Hashed Timelock Contract) is the primitive that makes Lightning payments atomic: the receiver reveals a preimage to claim funds, and a timelock refunds the sender if the route fails. Multi-hop payments chain HTLCs so either the whole payment completes or it is unwound.',
    domain: 'lightning',
    q: 'What is an HTLC in Lightning?'
  },
  {
    a: 'A Lightning invoice commits to a payment hash, the receiver has the matching preimage, and revealing it settles the payment. Never share a preimage before settlement, because anyone who learns it can claim the funds.',
    domain: 'lightning',
    q: 'What is the role of the payment hash and preimage in a Lightning payment?'
  },
  {
    a: 'BOLT11 is the classic invoice format (lnbc...), LNURL provides reusable web-style payment and withdraw links, and BOLT12 offers are reusable signed payment codes that hide invoice details until the payer requests one. Satsigner supports paying invoices and LNURL-Withdraw flows.',
    domain: 'lightning',
    q: 'What are BOLT11 invoices, LNURL, and BOLT12 offers?'
  },
  {
    a: 'Inbound liquidity is how much a channel partner can send to you; outbound liquidity is how much you can send them. Opening a channel with local funds gives outbound capacity, while receiving or buying inbound liquidity lets you accept payments.',
    domain: 'lightning',
    q: 'What are inbound and outbound liquidity in Lightning?'
  },
  {
    a: 'A cooperative close settles the latest channel state on-chain with both peers agreeing. A force close broadcasts a commitment transaction unilaterally; watchtowers monitor for old states and publish a justice transaction if a peer tries to cheat with a revoked state.',
    domain: 'lightning',
    q: 'What happens in a Lightning force close and what is a watchtower?'
  },
  {
    a: 'Routing nodes charge a base fee plus a parts-per-million rate on forwarded liquidity. Your payment also pays the on-chain cost to open or close channels, which is why very small Lightning payments can be uneconomical.',
    domain: 'lightning',
    q: 'How are Lightning routing fees calculated?'
  },
  {
    a: 'A Static Channel Backup (SCB) stores encrypted channel data needed to ask peers to force close and recover funds if your node is lost. It cannot recover off-chain funds alone; it lets you reclaim what is on-chain after remote closes, so keep it off-device and separate from your seed.',
    domain: 'lightning',
    q: 'What does a Static Channel Backup protect and what are its limits?'
  },
  {
    a: 'Lightning uses onion routing: each hop peels one encrypted layer and learns only the previous and next hop, not the whole route. The sender still reveals amounts to hops along the path, and large payments can be split into multi-part payments to reduce amount visibility.',
    domain: 'lightning',
    q: 'How does Lightning onion routing protect payment privacy?'
  },
  {
    a: 'Splicing lets peers add or remove funds from an open channel in a single on-chain transaction without closing it, while dual funding lets both peers contribute to opening a channel. Both reduce on-chain footprint and improve liquidity management.',
    domain: 'lightning',
    q: 'What are Lightning channel splicing and dual funding?'
  },
  {
    a: 'Lightning wallets are self-custodial only if you hold your node keys, but you still trust your node implementation to enforce channel state and stay online or backed up. A hosted or custodial Lightning service is an IOU and can freeze or lose funds.',
    domain: 'lightning',
    q: 'Is Lightning self-custodial and what are the trust assumptions?'
  },
  {
    a: 'In Satsigner go to Signer → Lightning to connect an LND REST node, view channels and balances, pay invoices, create invoices, inspect transactions, and manage channel backups.',
    domain: 'lightning',
    q: 'How do I use Lightning in Satsigner?'
  },

  // Ark
  {
    a: 'Ark is a Bitcoin Layer-2 protocol built around shared on-chain UTXOs and virtual outputs. Users receive VTXOs through periodic batch rounds run by an Ark Service Provider, can pay each other off-chain, and keep a unilateral exit path back to on-chain Bitcoin.',
    domain: 'ark',
    q: 'What is Ark?'
  },
  {
    a: 'A VTXO (Virtual Transaction Output) is an off-chain output that represents a claim on a shared on-chain UTXO. It is backed by pre-signed transactions that let the owner exit unilaterally, but it has an expiry and must be refreshed or exited before it lapses.',
    domain: 'ark',
    q: 'What is a VTXO in Ark?'
  },
  {
    a: 'Ark rounds batch many user operations into shared transactions, and the Ark Service Provider (ASP) coordinates them and provides liquidity. The ASP cannot steal your funds unilaterally, but it can censor or go offline, so liveness assumptions matter.',
    domain: 'ark',
    q: 'What is an Ark round and what does the Ark Service Provider do?'
  },
  {
    a: "Unilateral exit means you can broadcast pre-signed transactions yourself to claim your VTXO on-chain without the ASP's cooperation. It costs on-chain fees and can take time, so keep enough fee budget and exit before expiry.",
    domain: 'ark',
    q: 'What is a unilateral exit in Ark?'
  },
  {
    a: 'Boarding moves on-chain BTC into Ark as a VTXO, and offboarding moves a VTXO back on-chain to a Bitcoin address. Satsigner exposes these under Ark account settings alongside Receive, Send, VTXOs, Exits, and Swaps.',
    domain: 'ark',
    q: 'What do boarding and offboarding mean in Ark?'
  },
  {
    a: 'Lightning needs channels and liquidity per peer, while Ark uses shared UTXOs and VTXOs coordinated by an ASP with no per-payment channels. Lightning is better for instant routed payments; Ark trades some liveness assumptions for simpler shared liquidity and cheap interactive transfers.',
    domain: 'ark',
    q: 'How does Ark compare with Lightning?'
  },
  {
    a: "Ark VTXOs are claims on real on-chain Bitcoin with a unilateral exit path, while Cashu ecash is a bearer token backed by a mint's promise. Ark is closer to self-custody with exit rights; Cashu depends on trusting the mint not to default or freeze.",
    domain: 'ark',
    q: 'How does Ark compare with Cashu ecash?'
  },
  {
    a: 'VTXOs expire after a fixed period, so wallets must refresh them in a new round or exit on-chain before the deadline. If you ignore expiry, the ASP may no longer be obligated to honor the virtual output, and recovery becomes harder.',
    domain: 'ark',
    q: 'Why do Ark VTXOs expire and need renewal?'
  },
  {
    a: 'Ark can interoperate with Lightning through swaps: an Ark user pays a Lightning invoice via a liquidity provider, or receives Lightning funds that are converted into a VTXO. That lets Ark users reach Lightning merchants without opening channels.',
    domain: 'ark',
    q: 'How does Ark interact with Lightning payments?'
  },
  {
    a: 'Ark removes the need for channels and per-peer liquidity, but it relies on the ASP being online to co-sign rounds and serve exits, and it relies on pre-signed transaction chains remaining valid. It is not trustless in the same way as an on-chain UTXO you fully control.',
    domain: 'ark',
    q: 'What are the trust and liveness assumptions of Ark?'
  },
  {
    a: "Ark batches many users into shared transactions, so on-chain observers see aggregate activity rather than every user's individual payment graph. The ASP, however, coordinates rounds and can see participant relationships, so Ark is not complete privacy from the operator.",
    domain: 'ark',
    q: 'What privacy properties does Ark provide?'
  },
  {
    a: 'In Satsigner go to Signer → Ark to open an Ark account. Inside you can Receive, Send, inspect VTXOs, view Exits, run Swaps, pay Lightning invoices, use LNURL-Withdraw, and configure Boarding, Offboarding, and On-chain settings; server settings live in Settings → Ark.',
    domain: 'ark',
    q: 'How do I use Ark in Satsigner?'
  },

  // Cashu
  {
    a: 'Cashu is Chaumian ecash for Bitcoin: a mint issues blinded tokens backed by sats, and blind signatures let you spend tokens without the mint linking issuance to redemption. It is private bearer ecash, but you must trust the mint to hold the backing reserves.',
    domain: 'cashu',
    q: 'What is Cashu ecash?'
  },
  {
    a: 'The mint holds the Bitcoin reserves and issues ecash proofs. If the mint disappears, is hacked, or freezes redemptions, your tokens may be worthless, so use small amounts and mints you trust, and verify reserves where possible.',
    domain: 'cashu',
    q: 'What is the trust model of a Cashu mint?'
  },
  {
    a: 'A Cashu proof is a blinded signature from the mint worth a specific denomination. Tokens bundle proofs; whoever holds the proofs can spend them, so back up your ecash seed and treat tokens like cash.',
    domain: 'cashu',
    q: 'What are Cashu proofs and tokens?'
  },
  {
    a: 'NUTs are Cashu Improvement Proposals that standardize the protocol: NUT-00 covers basics, NUT-04 minting, NUT-05 melting, NUT-07 token state checks, NUT-09 restore, NUT-11 P2PK, NUT-12 DLEQ proofs, and NUT-13 deterministic secrets.',
    domain: 'cashu',
    q: 'What are Cashu NUTs?'
  },
  {
    a: 'Minting converts Lightning sats into ecash proofs, melting redeems proofs for a Lightning payment, and swapping exchanges proofs for new ones, often to split amounts or refresh privacy. All three are coordinated by the mint.',
    domain: 'cashu',
    q: 'What do mint, melt, and swap mean in Cashu?'
  },
  {
    a: "A DLEQ (Discrete Log Equality) proof (NUT-12) lets a wallet verify that every blinded signature it received is backed by the mint's public key, detecting a mint that issues unbacked tokens. It improves auditability but does not prove the mint holds full Bitcoin reserves.",
    domain: 'cashu',
    q: 'What does a DLEQ proof verify in Cashu?'
  },
  {
    a: 'Cashu wallets derive deterministic secrets from your seed (NUT-13), so a restore flow (NUT-09) can recover unspent proofs if you still have the seed. Back up the seed offline; lost proofs cannot be recovered from the mint without it.',
    domain: 'cashu',
    q: 'How does Cashu wallet recovery work?'
  },
  {
    a: 'NUT-11 Pay-to-Public-Key (P2PK) locks ecash proofs to a public key so only the holder of the matching private key can spend them, enabling conditional or escrowed transfers without giving up bearer-token privacy.',
    domain: 'cashu',
    q: 'What is Cashu P2PK?'
  },
  {
    a: 'Cashu tokens are bearer instruments: anyone who obtains the proofs can spend them, and the mint cannot reverse a completed spend. Keep tokens private and avoid pasting them into untrusted channels.',
    domain: 'cashu',
    q: 'Why must I keep Cashu tokens private?'
  },
  {
    a: 'Minting and melting happen over Lightning and can include routing fees; wallets may add a small fee reserve (NUT-08) to cover overpayment and return change. Always check the quoted fee before confirming.',
    domain: 'cashu',
    q: 'How do fees work when minting or melting Cashu?'
  },
  {
    a: 'Blind signatures unlink mint issuance from later redemption, so the mint sees amounts and timing but not who redeemed which token. Privacy is weaker if you reuse a mint or combine tokens in ways that correlate timing and amounts.',
    domain: 'cashu',
    q: 'How private is Cashu ecash from the mint?'
  },
  {
    a: 'Fedimint is a federated ecash system run by multiple guardians with threshold custody, while Cashu is usually a single mint. Fedimint reduces single-operator trust but adds federation assumptions; both are ecash systems with different trust models.',
    domain: 'cashu',
    q: 'How does Fedimint differ from Cashu?'
  },
  {
    a: 'In Satsigner go to Signer → Ecash to add or open a Cashu account. There you can connect a Mint under Account → Settings → Mint, Receive and Send tokens, inspect Proofs, and manage Seed, Backup, and Recovery.',
    domain: 'cashu',
    q: 'How do I use Cashu Ecash in Satsigner?'
  },

  // Nostr
  {
    a: 'A Nostr event is a signed JSON object with id, pubkey, created_at, kind, tags, content, and sig, identified by a SHA-256 hash and signed with Schnorr over secp256k1 (NIP-01). Anyone can publish events to relays and anyone can verify them independently.',
    domain: 'nostr',
    q: 'What is a Nostr event?'
  },
  {
    a: 'Relays are WebSocket servers that store and forward events. Clients connect to several relays, so your identity is portable and no single relay can block all access, though relays can see your IP and the events you publish or request.',
    domain: 'nostr',
    q: 'What are Nostr relays?'
  },
  {
    a: 'NIP-19 defines bech32 entities: npub for public keys, nsec for private keys, note for event ids, and nevent, naddr, and nprofile for richer references. Never share an nsec, because it is the private key for your identity.',
    domain: 'nostr',
    q: 'What are npub, nsec, note, and nevent in Nostr?'
  },
  {
    a: 'NIP-17 private direct messages use NIP-44 encryption and NIP-59 gift wrapping: the sender wraps a rumor (unsigned message) in a sealed event and then a gift-wrap event signed by a random ephemeral key, so relays cannot see who is messaging whom.',
    domain: 'nostr',
    q: 'How do Nostr private direct messages work?'
  },
  {
    a: 'NIP-46 Nostr Connect (a bunker) lets a remote signer hold your key while another client requests signatures over an encrypted relay connection. Your nsec stays in the bunker; the client only gets signed events after you approve.',
    domain: 'nostr',
    q: 'What is a NIP-46 Nostr bunker?'
  },
  {
    a: 'NIP-05 maps a human-readable identifier like name@domain to a DNS record and a pubkey. It is a convenience verification layer, not a security guarantee, because it depends on the domain owner and HTTPS.',
    domain: 'nostr',
    q: 'What is NIP-05?'
  },
  {
    a: 'Zaps (NIP-57) are Lightning payments attached to Nostr notes: a wallet pays a Lightning address and publishes a zap receipt event proving the payment. The zap amount and recipient are public on the note.',
    domain: 'nostr',
    q: 'What are Nostr zaps?'
  },
  {
    a: 'Blossom is a content-addressed file storage protocol for Nostr where files are identified by SHA-256 hash and uploaded to servers. Signers authorize uploads and deletions, and clients can fetch files from any server that has the hash.',
    domain: 'nostr',
    q: 'What is Blossom on Nostr?'
  },
  {
    a: 'Relay lists (NIP-65 and kind 10002) tell clients where your write events should go and where to look for your read events. Keeping the list current helps others find your notes and DMs, and lets you separate identities or topics across relays.',
    domain: 'nostr',
    q: 'What is a Nostr relay list?'
  },
  {
    a: 'Your Nostr identity is a secp256k1 key pair: the npub is public and the nsec is the secret. Treat the nsec like a private key, store it offline, and never type it into a website or chat.',
    domain: 'nostr',
    q: 'How do I keep my Nostr nsec key safe?'
  },
  {
    a: 'Relays see which events you publish and request, along with your IP address and timing, which can reveal social graph and interests. Use multiple relays, avoid publishing sensitive metadata, and consider Tor or a VPN if network privacy matters.',
    domain: 'nostr',
    q: 'What metadata can Nostr relays see?'
  },
  {
    a: 'In Satsigner go to Signer → Nostr to create or import a Nostr account. You can manage Profile, Keys, and Relays, send encrypted NIP-17 Chat, manage Contacts, publish Notes, use Calendar, upload to Blossom, use NIP-46 Bunker, configure Zaps, PoW, and Cache.',
    domain: 'nostr',
    q: 'What can I do with Nostr in Satsigner?'
  },
  {
    a: 'Notes are kind 1 events, long-form articles are kind 30023 (NIP-23), reactions are kind 7 (NIP-25), and calendar events use NIP-52 kinds. Replies use e-tag threading (NIP-10), and clients choose how to render these kinds.',
    domain: 'nostr',
    q: 'What are common Nostr event kinds?'
  },

  // Post-quantum cryptography
  {
    a: "Shor's algorithm breaks elliptic-curve and RSA cryptography by solving the discrete-log or factoring problem exponentially faster on a Cryptographically Relevant Quantum Computer. Grover's algorithm gives a quadratic speedup against symmetric hashes and ciphers, so AES-256 and SHA-256 keep roughly 128-bit security.",
    domain: 'post_quantum',
    q: "How do Shor's and Grover's algorithms threaten cryptography?"
  },
  {
    a: "Bitcoin currently secures funds with ECDSA and Schnorr over secp256k1, both elliptic-curve schemes that a CRQC could break with Shor's algorithm. A quantum computer powerful enough would derive private keys from exposed public keys.",
    domain: 'post_quantum',
    q: 'How is Bitcoin cryptography vulnerable to quantum computers?'
  },
  {
    a: 'BIP-360 describes long exposure attacks on public keys that sit exposed on-chain for a long time, versus short exposure attacks on keys revealed only in the mempool while a transaction waits to confirm. Long exposure is widely seen as the earlier threat and easiest to mitigate.',
    domain: 'post_quantum',
    q: 'What are long exposure and short exposure quantum attacks in Bitcoin?'
  },
  {
    a: 'P2PK outputs and P2TR (Taproot) outputs expose a public key directly on-chain, so they are vulnerable to long exposure. P2PKH, P2SH, P2WPKH, and P2WSH hide the key behind a hash until spending, and reused addresses or shared xpubs and descriptors also expose keys.',
    domain: 'post_quantum',
    q: 'Which Bitcoin output types are most exposed to quantum attacks?'
  },
  {
    a: 'NIST standardized post-quantum algorithms in FIPS 203 (ML-KEM, formerly Kyber) for key encapsulation, FIPS 204 (ML-DSA, formerly Dilithium) for signatures, and FIPS 205 (SLH-DSA, formerly SPHINCS+) for hash-based signatures. Falcon/FN-DSA is a related lattice signature standard in progress.',
    domain: 'post_quantum',
    q: 'What are the main NIST post-quantum standards?'
  },
  {
    a: 'Hash-based signatures like SLH-DSA/SPHINCS+ rely only on the security of hash functions, which is well understood, but their signatures are much larger (kilobytes) than ECDSA. They are a conservative choice for long-lived signatures where size is acceptable.',
    domain: 'post_quantum',
    q: 'Why are hash-based post-quantum signatures considered conservative?'
  },
  {
    a: 'Lattice-based schemes (ML-KEM, ML-DSA, Falcon) offer small keys and fast operations based on hard lattice problems. They are efficient but rely on newer assumptions and need careful implementation; hybrid schemes combine them with classical algorithms during migration.',
    domain: 'post_quantum',
    q: 'What are lattice-based post-quantum schemes?'
  },
  {
    a: 'BIP-360 proposes Pay-to-Merkle-Root (P2MR), a new script tree output type (bc1z...) that removes the Taproot key path and commits directly to a script Merkle root. That protects against long-exposure attacks on exposed keys and leaves room for post-quantum signatures later; it is a draft soft-fork proposal, not active.',
    domain: 'post_quantum',
    q: 'What does BIP-360 propose for Bitcoin quantum resistance?'
  },
  {
    a: 'BIP-361 is an informational proposal for post-quantum migration and a legacy signature sunset: it discusses how to move coins to quantum-resistant outputs and eventually phase out ECDSA/Schnorr spending. Migration requires re-spending UTXOs, so fees and coordination are major concerns.',
    domain: 'post_quantum',
    q: 'What is BIP-361?'
  },
  {
    a: 'Lightning and Nostr also use secp256k1 keys, so the same long-term quantum risk applies to channel keys, node identities, and Nostr nsec keys. Migrating them is harder because of on-chain channel state, pre-signed transactions, and social identity continuity.',
    domain: 'post_quantum',
    q: 'How do quantum computers affect Lightning and Nostr?'
  },
  {
    a: 'Post-quantum signatures are much larger than 64-byte Schnorr signatures, which increases transaction weight and fees in Bitcoin. Any migration must balance security margin, signature size, verification cost, and how quickly coins can move.',
    domain: 'post_quantum',
    q: 'Why are post-quantum signatures a fee and scalability challenge for Bitcoin?'
  },
  {
    a: 'Until quantum-resistant outputs exist, reducing long exposure helps: do not reuse addresses, do not share xpubs unnecessarily, and note that Taproot outputs expose a public key on-chain. Hash-hidden script types and fresh addresses reduce how long a key is exposed.',
    domain: 'post_quantum',
    q: 'What can Bitcoin users do today to reduce quantum exposure?'
  },
  {
    a: 'Quantum Key Distribution (QKD) uses quantum channels to exchange keys and needs specialized hardware and distance limits, while post-quantum cryptography is software running on existing networks. Bitcoin and most Internet systems are pursuing PQC, not QKD.',
    domain: 'post_quantum',
    q: 'What is the difference between QKD and post-quantum cryptography?'
  },
  {
    a: 'Harvest-now-decrypt-later means an attacker stores encrypted traffic today hoping a future quantum computer can decrypt it, which threatens long-lived confidentiality based on ECDH. It does not forge Bitcoin signatures by itself, but quantum key recovery could eventually make exposed public keys unsafe.',
    domain: 'post_quantum',
    q: 'What does harvest-now-decrypt-later mean?'
  },
  {
    a: "Cryptographic agility means designing systems so algorithms can be replaced without redesigning the whole protocol. Bitcoin's upgrade path is deliberately slow and consensus-driven, so post-quantum readiness depends on soft-fork proposals, wallets supporting new output types, and users moving funds.",
    domain: 'post_quantum',
    q: 'Why does cryptographic agility matter for Bitcoin quantum readiness?'
  },
  // Chain analysis, Chainalysis Chain/KYT-style tracing, and transaction forensics
  {
    a: 'Chainalysis Chain is a blockchain investigation and graphing product: it visualizes transactions as a graph, clusters addresses, attaches entity labels, and lets investigators follow fund flows across hops. It is proprietary surveillance tooling built from public chain data plus commercial attribution data.',
    domain: 'chain_analysis',
    q: 'What is Chainalysis Chain?'
  },
  {
    a: 'Chainalysis KYT (Know Your Transaction) is a transaction-monitoring service: exchanges and custodians send it addresses or transactions and receive risk scores, alerts, and sanctions exposure signals to support AML compliance. It is a commercial risk-scoring API, not a consensus rule or a legal determination.',
    domain: 'chain_analysis',
    q: 'What is Chainalysis KYT?'
  },
  {
    a: 'KYT scores are proprietary blends of heuristics, entity labels, direct and indirect exposure to risky sources, and sanctions screening. They are useful triage signals but can produce false positives, so a high score is not proof of wrongdoing and a low score is not a guarantee of legality.',
    domain: 'chain_analysis',
    q: 'How do KYT risk scores work and how reliable are they?'
  },
  {
    a: 'The common-input-ownership heuristic assumes that addresses spent together in one transaction belong to the same wallet, so analysts union them into a cluster. It breaks down for CoinJoin, shared custody, exchange batch withdrawals, and anyone who deliberately mixes inputs.',
    domain: 'chain_analysis',
    q: 'What is the common-input-ownership heuristic?'
  },
  {
    a: "Change detection looks for an output that is likely the spender's remainder, often using clues like a fresh address, a script type matching the inputs, a non-round value, or an unlabeled output next to a labeled payment. It is a probabilistic heuristic, not a fact.",
    domain: 'chain_analysis',
    q: 'How do chain analysts identify change outputs?'
  },
  {
    a: 'A peel chain is a sequence of transactions where one large input is repeatedly split into a payment plus change, with the change funding the next transaction. Analysts follow the change trail across hops to link a long history, which is why peel chains are a privacy leak.',
    domain: 'chain_analysis',
    q: 'What is a peel chain in blockchain analysis?'
  },
  {
    a: 'Consolidation is a transaction that spends many UTXOs into one or two outputs. It saves future fees, but it also proves the consolidated coins share an owner under common-input ownership, so consolidating KYC and non-KYC coins links them.',
    domain: 'chain_analysis',
    q: 'Why do consolidation transactions matter for chain analysis?'
  },
  {
    a: 'CoinJoin and equal-output mixing create several outputs of identical value so an observer cannot tell which output belongs to which participant. Analysts still look at input/output amounts, timing, and follow-up consolidation, and many KYT providers treat mixing as higher-risk exposure.',
    domain: 'chain_analysis',
    q: 'How does chain analysis treat CoinJoin and equal-output mixing?'
  },
  {
    a: 'Address reuse appears when the same address receives or sends more than once, or is used as an input across transactions. It creates unambiguous links between those transactions and is one of the strongest and easiest chain-analysis signals.',
    domain: 'chain_analysis',
    q: 'Why is address reuse a chain-analysis signal?'
  },
  {
    a: 'Taint or provenance analysis follows funds backward from a target output through hops and assigns exposure to labeled sources such as exchanges, mixers, or sanctioned addresses. Hop distance and taint percentages are heuristics: coins are fungible, and a small tainted input does not make the whole wallet criminal.',
    domain: 'chain_analysis',
    q: 'What is taint or provenance analysis?'
  },
  {
    a: 'Sanctions screening checks addresses and transactions against lists such as OFAC SDN or EU/UK sanctions lists. It is a compliance requirement for regulated intermediaries, but off-chain legal status and identity cannot be proven from on-chain data alone, and false positives are common.',
    domain: 'chain_analysis',
    q: 'How does sanctions screening relate to on-chain analysis?'
  },
  {
    a: 'Entity attribution maps addresses to organizations such as exchanges, miners, payment processors, or mixers using deposits, withdrawal patterns, public disclosures, and commercial data. Attribution is probabilistic and can mislabel shared wallets, hot-wallet batches, or custodial services.',
    domain: 'chain_analysis',
    q: 'How do chain-analysis firms attribute addresses to entities?'
  },
  {
    a: 'To reduce chain-analysis exposure, avoid address reuse, do not merge UTXOs from different privacy clusters, keep KYC and non-KYC coins separate, use fresh change addresses, and consider PayJoin, CoinJoin, Silent Payments, or layer-2 transfers when appropriate. None of these is a guarantee against surveillance.',
    domain: 'chain_analysis',
    q: 'What practical steps reduce my exposure to chain analysis?'
  },
  {
    a: 'Uploading addresses, UTXOs, or transaction graphs to a hosted chain-analysis or KYT service reveals your wallet relationships and counterparties to that provider. Offline analysis on your own device avoids sharing that data, but it only sees the data you supply and cannot check live sanctions lists.',
    domain: 'chain_analysis',
    q: 'What are the privacy risks of using hosted chain-analysis or KYT services?'
  },
  {
    a: 'I run fully offline, so I cannot query Chainalysis, Chain, OFAC, or any live blockchain API. I can perform a heuristic review of transaction graphs or wallet labels you provide using public heuristics, and I clearly label uncertainty and the limits of the data.',
    domain: 'chain_analysis',
    q: 'Can Satsigner Intelligence query Chainalysis or live sanctions lists?'
  },
  {
    a: 'If an exchange or KYT provider flags your deposit, contact the provider through its official support channel, provide the transaction history and source-of-funds documentation it asks for, avoid moving more funds into the flagged path, and keep records. No wallet can guarantee how a third-party risk engine will score you.',
    domain: 'chain_analysis',
    q: 'What should I do if a transaction is flagged by KYT?'
  },
  {
    a: 'A self-audit walks your own transaction graph backward from each UTXO, lists labeled sources and hop distances, checks for address reuse, common-input clusters, change-output leaks, consolidations, and peel chains, then compares the result with your intended privacy policy.',
    domain: 'chain_analysis',
    q: 'How do I run a privacy self-audit using chain-analysis heuristics?'
  }
]
