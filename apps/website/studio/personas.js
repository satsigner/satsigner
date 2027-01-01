/* Demo personas. Swaps the shared fixtures (accounts, activity, Nostr identity)
   so the prototype can be walked as three different people. No keys, no network. */

function personaShot(persona) {
  return persona.images[persona.shot || 0]
}

function personaTx(p) {
  return {
    type: p.type,
    label: p.label,
    tags: p.tags || [],
    amount: p.amount,
    fiat: p.fiat,
    historical: p.historical || '',
    priceChange: p.priceChange || '',
    ago: p.ago,
    txid: p.txid,
    conf: p.conf,
    block: p.block,
    balance: p.balance,
    inputs: p.inputs || 1,
    outputs: p.outputs || (p.type === 'send' ? 2 : 1),
    size: p.size || 222,
    vsize: p.vsize || 141,
    weight: p.weight || 561,
    fee: p.fee || 180,
    version: 2,
    payjoin: p.payjoin || false,
    rbf: p.rbf || false,
    contributed: p.contributed,
    flowInputs: p.flowInputs,
    flowOutputs: p.flowOutputs
  }
}

const STUDIO_PERSONAS = [
  {
    id: 'cold',
    name: 'Mira Voss',
    role: 'Cold storage',
    personality: 'Patient, private, allergic to hot wallets.',
    bio: 'Mira moved coins off an exchange in 2021 and has barely touched them. The phone holds a watch-only descriptor. The keys live on two metal plates and a laptop that stays offline. She checks the vault a few times a year and writes labels for whoever inherits it.',
    motivation: 'Keep the coins where a hurried decision cannot reach them, and leave instructions a heir can follow without her in the room.',
    useCases: [
      'Watch-only vault monitoring & UTXO labeling',
      '2-of-3 air-gapped PSBT multisig & descriptor backup',
      'Nostr backup of descriptor notes & inheritance instructions'
    ],
    layers: [
      { layer: 'Nostr', name: 'vault', detail: 'Descriptor backup · 1 relay · no zaps' }
    ],
    dashboard: {
      network: 'bitcoin',
      ark: { active: false },
      lightning: { active: false },
      ecash: { active: false },
      nostr: { active: true, alias: 'vault', relayConnected: true, nip46Sessions: 0, nip46Pending: 0 },
      branta: { active: false },
      agentSessions: { active: false },
      explorer: {
        preferredNetwork: 'bitcoin',
        serverName: 'Umbrel · Bitcoin Core',
        backend: 'electrum',
        serverPrivacy: 'own',
        connected: true
      },
      converter: {
        priceSource: 'local',
        priceSourceLabel: 'Local',
        energy: { configured: false }
      }
    },
    attacks: ['A swapped descriptor note', 'A helper who photographs a metal plate', 'A watch-only wallet that turns out to be spendable', 'Inheritance papers that include the passphrase'],
    fears: ['Moving coins by mistake', 'A fire that takes both plates', 'Someone treating the blue envelope as the whole key'],
    tradeoffs: [
      'Slow to spend — any move requires pulling out offline signers and passing PSBTs',
      'No instant layers (Lightning, Ark, eCash) on the phone for small spends',
      'Zero social recovery; losing both plates or the passphrase is permanent'
    ],
    images: [
      { src: '/imgs/studio/personas/mira-study.jpg?v=2', alt: 'Photorealistic scene of Mira Voss in a wood-paneled study, checking the wallet on her phone at an oak desk.' },
      { src: '/imgs/studio/personas/mira-app.jpg', alt: 'Photorealistic over-the-shoulder shot of Mira Voss at a wooden desk selecting spendable UTXO bubbles on SatSigner.' }
    ],
    accounts: [
      {
        name: 'Inheritance',
        network: 'signet',
        balance: 148767137,
        fiat: '148,767.14',
        fingerprint: 'a3f19c72',
        watchOnly: true,
        stats: [['12', 'Transactions'], ['9', 'Addresses'], ['6', 'Outputs'], ['0', 'Mempool']]
      },
      {
        name: 'Air gap',
        network: 'signet',
        balance: 20716713,
        fiat: '20,716.71',
        fingerprint: '7e04b8d1',
        watchOnly: false,
        multisig: true,
        stats: [['2', 'Transactions'], ['2', 'Addresses'], ['2', 'Outputs'], ['0', 'Mempool']]
      }
    ],
    activity: {
      a3f19c72: [
        personaTx({ type: 'receive', label: 'DCA 2021', tags: ['cold'], amount: 41837219, fiat: '41,837.22', historical: '23,800.00', priceChange: '+76%', ago: 'Feb 18, 2021 · 5 years ago', txid: 'dca2021aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 284000, block: 671200, balance: 41837219, fee: 420 }),
        personaTx({ type: 'receive', label: 'Bonus', tags: ['cold'], amount: 52400000, fiat: '52,400.00', historical: '25,600.00', priceChange: '+105%', ago: 'May 19, 2021 · 5 years ago', txid: 'bonus21aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 271000, block: 684200, balance: 94237219, fee: 360 }),
        personaTx({ type: 'send', label: 'House deposit', tags: ['spend'], amount: 38500000, fiat: '38,500.00', historical: '15,900.00', priceChange: '+142%', ago: 'Jun 14, 2022 · 4 years ago', txid: 'house22aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 214000, block: 741200, balance: 55737219, inputs: 2, outputs: 2, fee: 620 }),
        personaTx({ type: 'receive', label: 'DCA 2022', tags: ['cold'], amount: 34204883, fiat: '34,204.88', historical: '8,150.00', priceChange: '+320%', ago: 'Aug 9, 2022 · 4 years ago', txid: 'dca2022bb22cc33dd44ee55ff66778899aabbccddeeff0011223344556677', conf: 206000, block: 749200, balance: 89942102, fee: 310 }),
        personaTx({ type: 'receive', label: 'Inheritance', tags: ['estate'], amount: 88608447, fiat: '88,608.45', historical: '21,400.00', priceChange: '+314%', ago: 'Dec 5, 2022 · 4 years ago', txid: 'inherit011aa22bb33cc44dd55ee66ff778899aabbccddeeff0011223344', conf: 189000, block: 766200, balance: 178550549, fee: 540 }),
        personaTx({ type: 'send', label: 'Tax reserve', tags: ['estate'], amount: 42000000, fiat: '42,000.00', historical: '11,000.00', priceChange: '+282%', ago: 'Jan 30, 2023 · 3 years ago', txid: 'tax2023aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 181000, block: 774200, balance: 136550549, inputs: 2, outputs: 2, fee: 710 }),
        personaTx({ type: 'send', label: 'Multisig vault', tags: ['cold'], amount: 35200000, fiat: '35,200.00', historical: '18,200.00', priceChange: '+93%', ago: 'Apr 12, 2024 · 2 years ago', txid: 'msig24aa11bb22cc33dd44ee55ff66778899aabbccddeeff0011223344556', conf: 118000, block: 837200, balance: 101350549, inputs: 2, outputs: 2, fee: 840 }),
        personaTx({ type: 'receive', label: 'Consulting', tags: ['income'], amount: 44800000, fiat: '44,800.00', historical: '26,400.00', priceChange: '+70%', ago: 'Jun 14, 2024 · 2 years ago', txid: 'cons24aa11bb22cc33dd44ee55ff66778899aabbccddeeff0011223344556', conf: 109000, block: 846200, balance: 146150549, fee: 480 }),
        personaTx({ type: 'receive', label: 'Estate final', tags: ['estate'], amount: 36500000, fiat: '36,500.00', historical: '31,900.00', priceChange: '+14%', ago: 'May 6, 2025 · 1 year ago', txid: 'estate25aa11bb22cc33dd44ee55ff66778899aabbccddeeff00112233445', conf: 62000, block: 893200, balance: 182650549, fee: 510 }),
        personaTx({ type: 'send', label: 'Family trust', tags: ['estate'], amount: 51400000, fiat: '51,400.00', historical: '57,100.00', priceChange: '-10%', ago: 'Jul 1, 2025 · 1 year ago', txid: 'trust25aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 54000, block: 901200, balance: 131250549, inputs: 3, outputs: 2, fee: 920 }),
        personaTx({ type: 'receive', label: 'DCA 2026', tags: ['cold'], amount: 24400000, fiat: '24,400.00', historical: '20,700.00', priceChange: '+18%', ago: 'Apr 21, 2026 · 8 months ago', txid: 'dca2026aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 19500, block: 935700, balance: 155650549, fee: 390 }),
        personaTx({ type: 'send', label: 'Vault sweep', tags: ['consolidate'], amount: 6883412, fiat: '6,883.41', historical: '5,420.00', priceChange: '+27%', ago: 'Jun 19, 2026 · 6 months ago', txid: 'sweep0011aa22bb33cc44dd55ee66ff778899aabbccddeeff001122334455', conf: 11000, block: 944200, balance: 148767137, inputs: 3, outputs: 1, fee: 890 })
      ],
      '7e04b8d1': [
        personaTx({ type: 'receive', label: 'Cold storage', tags: ['multisig'], amount: 18473291, fiat: '18,473.29', historical: '9,800.00', priceChange: '+114%', ago: 'Jun 9, 2022 · 4 years ago', txid: 'airgap0011aa22bb33cc44dd55ee66ff778899aabbccddeeff0011223344', conf: 210000, block: 740200, balance: 18473291, fee: 250 }),
        personaTx({ type: 'receive', label: 'Cold storage', tags: ['multisig'], amount: 3291084, fiat: '3,291.08', historical: '2,040.00', priceChange: '+61%', ago: 'Feb 1, 2024 · 2 years ago', txid: 'airgap0022bb33cc44dd55ee66ff778899aabbccddeeff00112233445566', conf: 110000, block: 828800, balance: 21764375, fee: 180 }),
        personaTx({ type: 'send', label: 'Vault sweep', tags: ['consolidate'], amount: 1047662, fiat: '1,047.66', ago: 'Sep 12, 2025 · 1 year ago', txid: 'airgap0033cc44dd55ee66ff778899aabbccddeeff001122334455667788', conf: 52000, block: 910400, balance: 20716713, inputs: 2, outputs: 1, fee: 640 })
      ]
    },
    nostr: {
      meName: 'vault',
      meExtra: { nip05: '', lud16: '', about: 'Watch-only. Keys stay offline. If you are reading this, check the descriptor note.' },
      mnemonic: 'vault ocean quiet stone winter river copper lantern harbor meadow cedar frost',
      contacts: [
        { name: 'Notary', about: 'Holds one plate. Does not have the passphrase.' }
      ],
      notes: [
        { me: true, id: 'n1', kind: 1, atOffset: 864e5 * 400, content: 'Descriptor for the inheritance vault is on the card in the blue envelope. Two of three. Do not move coins unless both plates are in the room.' }
      ],
      zaps: [],
      files: [
        { name: 'descriptor.txt', ext: 'txt', mime: 'text/plain', category: 'document', size: 860, days: 400 }
      ],
      calendar: [],
      chats: [],
      relays: ['wss://relay.damus.io'],
      customRelays: [],
      sessions: [],
      cache: { ownNotes: 1, ownZaps: 0, feedNotes: 0, zapReceipts: 0, profiles: 2 },
      presets: [100000, 1000000],
      oneTap: '',
      autoApprove: false
    }
  },
  {
    id: 'nyx',
    name: 'Nyx',
    role: 'Cypherpunk',
    personality: 'Fast, opinionated, treats the phone as a signing device.',
    bio: 'Nyx runs a hot wallet for the week, a 2-of-3 with two friends, and a Nostr identity that is the device group. Coinjoin and payjoin labels are how they remember which coins are still clean. The feed is busy. The legal name is not on the profile.',
    motivation: 'Spend without a name on the coins, and keep the council stash out of the wallet that pays for the week.',
    useCases: [
      'CoinJoin / Payjoin UTXO isolation & BIP-329 labels',
      'Lightning (LND) & eCash (Cashu) for private day-to-day spends',
      'Ark VTXOs for instant off-chain settlements without channel management',
      'Nostr device group (NIP-46 bunker, NIP-17 cosigner chat & zaps)'
    ],
    layers: [
      { layer: 'Lightning', name: 'LND node', balance: 850000, detail: '2 channels · LNURL & zaps' },
      { layer: 'Ark', name: 'Ark signet', balance: 420000, detail: '3 VTXOs · instant rounds' },
      { layer: 'eCash', name: 'Cashu mint', balance: 42500, detail: '1 mint · blind tokens' },
      { layer: 'Nostr', name: 'nyx', detail: 'NIP-46 bunker · 3 sessions · NIP-17 chat' }
    ],
    dashboard: {
      network: 'signet',
      ark: {
        active: true,
        accountCount: 1,
        vtxoCount: 3,
        spendableSats: 335000,
        pendingSats: 20000,
        needsRefreshSats: 65000,
        totalSats: 420000,
        txLabels: { labeled: 6, total: 7 }
      },
      lightning: {
        active: true,
        alias: 'LND node',
        isConnected: true,
        channelCount: 2,
        balanceSats: 850000,
        localBalanceSats: 540000,
        remoteBalanceSats: 310000,
        onchainBalanceSats: 120000,
        includedInTotal: true,
        txLabels: { labeled: 9, total: 11 }
      },
      ecash: {
        active: true,
        accountCount: 1,
        mintCount: 2,
        connectedMints: 2,
        mintStatuses: [true, true],
        balanceSats: 42500,
        includedInTotal: true,
        txLabels: { labeled: 4, total: 5 }
      },
      nostr: { active: true, alias: 'nyx', relayConnected: true, nip46Sessions: 3, nip46Pending: 1 },
      branta: { active: true, mode: 'strict', verifiedCount: 6 },
      agentSessions: { active: false },
      explorer: {
        preferredNetwork: 'bitcoin',
        serverName: 'fulcrum.nyx.onion',
        backend: 'electrum',
        serverPrivacy: 'tor',
        connected: true
      },
      converter: {
        priceSource: 'remote',
        priceSourceLabel: 'mempool.space',
        energy: { configured: true, opReturnContent: 'nyx-node · 12.4 kWh', rpcUrl: 'http://127.0.0.1:8332' }
      }
    },
    attacks: ['Address reuse after a coinjoin', 'A relay that logs the device group', 'A cosigner who broadcasts before the second signature', 'A phone backup that includes the seed'],
    fears: ['A clean coin falling back into the hot wallet', 'A legal name leaking through a nip-05', 'Losing one cosigner and stalling the 2-of-3'],
    tradeoffs: [
      'High cognitive load — juggling UTXO piles, BIP-329 labels, channels, VTXOs, and mints',
      'Hot keys and Nostr bunker live on a daily-driver phone',
      'CoinJoin rounds, on-chain fees, and cosigner coordination add friction and cost'
    ],
    images: [
      { src: '/imgs/studio/personas/nyx-room.jpg', alt: 'Photorealistic scene of Nyx in a computer room, hood up, holding a phone among monitors and servers.' },
      { src: '/imgs/studio/personas/nyx-app.jpg', alt: 'Photorealistic over-the-shoulder shot of Nyx in a hoodie at a workstation opening a Lightning channel on SatSigner.' }
    ],
    accounts: [
      {
        name: 'Hot',
        network: 'signet',
        balance: 807217,
        fiat: '807.22',
        fingerprint: '2c8a91f4',
        watchOnly: false,
        stats: [['18', 'Transactions'], ['22', 'Addresses'], ['9', 'Outputs'], ['12400', 'Mempool']]
      },
      {
        name: 'Council',
        network: 'signet',
        balance: 6180514,
        fiat: '6,180.51',
        fingerprint: '91d6e0ab',
        watchOnly: false,
        multisig: true,
        stats: [['7', 'Transactions'], ['8', 'Addresses'], ['4', 'Outputs'], ['0', 'Mempool']]
      },
      {
        name: 'Nostr device',
        network: 'signet',
        balance: 208195,
        fiat: '208.20',
        fingerprint: '5b17c3e8',
        watchOnly: false,
        stats: [['4', 'Transactions'], ['4', 'Addresses'], ['3', 'Outputs'], ['2100', 'Mempool']]
      }
    ],
    activity: {
      '2c8a91f4': [
        personaTx({ type: 'receive', label: 'Coinjoin', tags: ['mix'], amount: 487331, fiat: '487.33', historical: '470.00', priceChange: '+6%', ago: 'Sep 2, 2026 · 2 months ago', txid: 'cj0001aa11bb22cc33dd44ee55ff66778899aabbccddeeff00112233445566', conf: 8000, block: 910200, balance: 487331, inputs: 5, outputs: 5, fee: 2400 }),
        personaTx({ type: 'send', label: 'Samourai change', tags: ['mix', 'change'], amount: 79418, fiat: '79.42', ago: 'Sep 2, 2026 · 2 months ago', txid: 'cj0002bb22cc33dd44ee55ff66778899aabbccddeeff001122334455667788', conf: 7998, block: 910202, balance: 407913, inputs: 1, outputs: 2, fee: 410 }),
        personaTx({
          type: 'receive', label: 'Payjoin', tags: ['payjoin'], amount: 173846, fiat: '173.85', ago: 'Sep 18, 2026 · 1 month ago',
          txid: 'pj0003cc33dd44ee55ff66778899aabbccddeeff00112233445566778899', conf: 5600, block: 912600, balance: 581759,
          inputs: 2, outputs: 2, fee: 520, payjoin: true, contributed: 61247,
          flowInputs: [
            { value: 61247, label: 'Hot', ours: true, from: '2c8a91f4aa' },
            { value: 250000, label: 'Counterparty', ours: false, from: 'e44f02d199aa' }
          ],
          flowOutputs: [
            { value: 173846, label: 'Payjoin', ours: true, to: 'tb1qnyxpayjoin' },
            { value: 122725, label: 'Sender change', ours: false, to: 'tb1qsender009' },
            { value: 522, label: 'Miner fee', fee: true }
          ]
        }),
        personaTx({ type: 'send', label: 'Op return', tags: ['op_return'], amount: 546, fiat: '0.55', ago: 'Oct 1, 2026 · 4 weeks ago', txid: 'op0004dd44ee55ff66778899aabbccddeeff00112233445566778899aabb', conf: 3800, block: 914400, balance: 581213, outputs: 2, fee: 330 }),
        personaTx({ type: 'send', label: 'Nym', tags: ['nostr'], amount: 18437, fiat: '18.44', ago: 'Oct 20, 2026 · 10 days ago', txid: 'nym005ee55ff66778899aabbccddeeff00112233445566778899aabbccdd', conf: 1200, block: 917000, balance: 562776, fee: 210 }),
        personaTx({ type: 'receive', label: 'Coinjoin', tags: ['mix'], amount: 263914, fiat: '263.91', ago: 'Oct 28, 2026 · 2 days ago', txid: 'cj0006ff66778899aabbccddeeff00112233445566778899aabbccddee', conf: 40, block: 918160, balance: 826690, inputs: 8, outputs: 8, fee: 3100 }),
        personaTx({ type: 'send', label: 'RBF bump', tags: ['rbf'], amount: 19473, fiat: '19.47', ago: 'Oct 30, 2026 · today', txid: 'rbf007778899aabbccddeeff00112233445566778899aabbccddeeff00', conf: 0, block: 0, balance: 807217, rbf: true, fee: 980 })
      ],
      '91d6e0ab': [
        personaTx({ type: 'receive', label: 'Council deposit', tags: ['multisig'], amount: 4837291, fiat: '4,837.29', ago: 'Apr 4, 2026 · 7 months ago', txid: 'ms0001aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 28000, block: 890100, balance: 4837291, fee: 400 }),
        personaTx({ type: 'receive', label: 'Council deposit', tags: ['multisig'], amount: 1926440, fiat: '1,926.44', ago: 'Jul 19, 2026 · 3 months ago', txid: 'ms0002bb22cc33dd44ee55ff66778899aabbccddeeff0011223344556677', conf: 14000, block: 904200, balance: 6763731, fee: 360 }),
        personaTx({ type: 'send', label: 'Nym', tags: ['cosign'], amount: 583217, fiat: '583.22', ago: 'Oct 8, 2026 · 3 weeks ago', txid: 'ms0003cc33dd44ee55ff66778899aabbccddeeff00112233445566778899', conf: 2800, block: 915400, balance: 6180514, inputs: 2, outputs: 2, fee: 740 })
      ],
      '5b17c3e8': [
        personaTx({ type: 'receive', label: 'Zap sink', tags: ['nostr', 'lightning'], amount: 87413, fiat: '87.41', ago: 'Aug 1, 2026 · 3 months ago', txid: 'dv0001aa11bb22cc33dd44ee55ff66778899aabbccddeeff001122334455', conf: 12000, block: 906100, balance: 87413, fee: 140 }),
        personaTx({ type: 'receive', label: 'Zap sink', tags: ['nostr'], amount: 141902, fiat: '141.90', ago: 'Oct 11, 2026 · 3 weeks ago', txid: 'dv0002bb22cc33dd44ee55ff66778899aabbccddeeff0011223344556677', conf: 2400, block: 915800, balance: 229315, fee: 160 }),
        personaTx({ type: 'send', label: 'Relay fee', tags: ['nostr'], amount: 17846, fiat: '17.85', ago: 'Oct 29, 2026 · yesterday', txid: 'dv0003cc33dd44ee55ff66778899aabbccddeeff00112233445566778899', conf: 12, block: 918188, balance: 211469, fee: 200 }),
        personaTx({ type: 'send', label: '', tags: [], amount: 3274, fiat: '3.27', ago: 'Oct 30, 2026 · today', txid: 'dv0004dd44ee55ff66778899aabbccddeeff00112233445566778899aabb', conf: 0, block: 0, balance: 208195, rbf: true, fee: 90 })
      ]
    },
    nostr: {
      meName: 'nyx',
      meExtra: { nip05: 'nyx@nostr.example', lud16: 'nyx@getalby.com', about: 'Signing device with a feed. Coins are labeled. The name is not.' },
      mnemonic: 'nym shadow relay cipher orbit vault signal quiet mesh frost cedar lantern',
      contacts: [
        { name: 'ash', nip05: 'ash@nostr.example', about: 'Cosigner. Holds key 2 of the council.' },
        { name: 'quill', about: 'Writes the long notes. Runs a relay.' },
        { name: 'moth', nip05: 'moth@citadel.example', lud16: 'moth@coinos.io', about: 'Payjoin counterparty.' },
        { name: 'kite', about: 'Device group. Signs from a second phone.' }
      ],
      notes: [
        { me: true, id: 'n1', kind: 1, hours: 5, content: 'Payjoin landed. Receiver added a coin. Labels updated: Payjoin, not income.' },
        { contact: 2, id: 'n2', kind: 1, hours: 8, content: 'Your output was the one with the odd amount. I did not reuse the change address.' },
        { me: true, id: 'n3', kind: 1, hours: 20, content: 'Council PSBT is on the device group. Two signatures. Do not broadcast until ash replies.' },
        { contact: 1, id: 'n4', kind: 30023, hours: 30, content: '# Labels are the memory\n\nIf the coin has no label it does not get spent. Coinjoin, payjoin, and the OP_RETURN stay in different piles.' },
        { contact: 0, id: 'n5', kind: 1, hours: 48, content: 'Signed. Broadcasting from my side so the hot wallet does not touch the council change.' },
        { me: true, id: 'n6', kind: 1, hours: 2, content: 'gm. RBF is sitting in the mempool on purpose.' }
      ],
      zaps: [
        { id: 'z1', from: 2, sats: 2100, hours: 4, comment: 'for the payjoin note', note: 'n1', incoming: true },
        { id: 'z2', fromMe: true, to: 1, sats: 1000, hours: 18, comment: '', note: 'n4', incoming: false },
        { id: 'z3', from: 0, sats: 21000, hours: 40, comment: 'council coffee', note: 'n3', incoming: true },
        { id: 'z4', from: 3, sats: 500, hours: 6, comment: 'signed', note: 'n6', incoming: true }
      ],
      files: [
        { name: 'avatar.png', ext: 'png', mime: 'image/png', category: 'image', size: 182344, days: 2 },
        { name: 'council-descriptor.txt', ext: 'txt', mime: 'text/plain', category: 'document', size: 1240, days: 40 },
        { name: 'labels-bip329.jsonl', ext: 'jsonl', mime: 'application/jsonl', category: 'document', size: 4211, days: 6 },
        { name: 'psbt-council.psbt', ext: 'psbt', mime: 'application/octet-stream', category: 'other', size: 2048, days: 3 }
      ],
      calendar: [
        { title: 'Council key check', days: 6, hours: 2, location: 'Signal then Nostr' },
        { title: 'Payjoin office hours', days: 12, location: 'Online' }
      ],
      chats: [
        { contact: 3, unread: 1, lines: [
          { them: true, hours: 3, text: 'PSBT is in the group. I can sign key 3.' },
          { hours: 2.8, text: 'Wait for ash. Do not broadcast the hot-wallet change into it.' },
          { them: true, hours: 2.5, text: 'Holding.' }
        ]},
        { contact: 0, unread: 1, lines: [
          { them: true, hours: 26, text: 'Can you cosign the vault spend?' },
          { hours: 20, text: 'Signed. Note is up.' }
        ]},
        { contact: 2, lines: [
          { them: true, hours: 9, text: 'Payjoin proposal sent. Odd-sized output is yours.' },
          { hours: 8.5, text: 'Added a coin from Hot. Label is Payjoin.' }
        ]}
      ],
      relays: ['wss://nos.lol', 'wss://relay.damus.io', 'wss://relay.primal.net', 'wss://relay.nostr.band'],
      customRelays: ['wss://relay.nyx.example'],
      sessions: [
        { name: 'Amethyst', relay: 'wss://relay.nsec.app', status: 'connected', hours: 0.4 },
        { name: 'Gossip', relay: 'wss://relay.damus.io', status: 'connected', hours: 5 },
        { name: 'Coracle', relay: 'wss://relay.nsec.app', status: 'disconnected', days: 2 }
      ],
      cache: { ownNotes: 640, ownZaps: 188, feedNotes: 9020, zapReceipts: 1440, profiles: 310 },
      presets: [21, 210, 2100, 21000],
      oneTap: '21',
      autoApprove: true
    }
  },
  {
    id: 'leo',
    name: 'Leo Park',
    role: 'Beginner',
    personality: 'Curious, careful, still naming things out loud.',
    bio: 'Leo set the app up last month after his dad walked him through a seed phrase on paper. There is one wallet. The labels say what the money was for, because “UTXO” did not stick. Nostr is a profile photo and a single gm.',
    motivation: 'Learn self-custody with amounts he can afford to lose, and pay for ordinary things without calling his dad first.',
    useCases: [
      'Single-sig Signet wallet for everyday learning',
      'Lightning & eCash for small market, coffee & bus payments',
      'Starter Nostr profile with Damus bunker & simple chats'
    ],
    layers: [
      { layer: 'Lightning', name: 'Pocket LN', balance: 25000, detail: 'BOLT11 & LNURL payments' },
      { layer: 'eCash', name: 'Market mint', balance: 12000, detail: 'Cashu tokens for snacks & bus' },
      { layer: 'Nostr', name: 'leo', detail: 'Damus session · 1 contact · gm note' }
    ],
    dashboard: {
      network: 'signet',
      ark: { active: false },
      lightning: {
        active: true,
        alias: 'Pocket LN',
        isConnected: true,
        channelCount: 1,
        balanceSats: 25000,
        localBalanceSats: 25000,
        remoteBalanceSats: 15000,
        onchainBalanceSats: 0,
        includedInTotal: true,
        txLabels: { labeled: 3, total: 4 }
      },
      ecash: {
        active: true,
        accountCount: 1,
        mintCount: 1,
        connectedMints: 1,
        mintStatuses: [true],
        balanceSats: 12000,
        includedInTotal: true,
        txLabels: { labeled: 2, total: 3 }
      },
      nostr: { active: true, alias: 'leo', relayConnected: true, nip46Sessions: 1, nip46Pending: 0 },
      branta: { active: false },
      agentSessions: { active: false },
      explorer: {
        preferredNetwork: 'signet',
        serverName: 'mempool.space',
        backend: 'esplora',
        serverPrivacy: 'public',
        connected: true
      },
      converter: {
        priceSource: 'remote',
        priceSourceLabel: 'mempool.space',
        energy: { configured: false }
      }
    },
    attacks: ['A fake wallet app', 'A market QR that is not the stall’s', 'The seed saved in a notes app', 'A friend who says to screenshot the words'],
    fears: ['Sending to the wrong address', 'Losing the paper seed', 'Looking lost in front of the vendor'],
    tradeoffs: [
      'Single hot key on one phone — no multisig or air-gapped cold storage',
      'Small eCash and Lightning balances carry mint and channel-partner trust',
      'No coin-control discipline yet; change outputs mix together over time'
    ],
    images: [
      { src: '/imgs/studio/personas/leo-market.jpg?v=3', alt: 'Photorealistic scene of Leo Park from behind, olive cap, confirming a 5,000 sat payment at a farmers market.' },
      { src: '/imgs/studio/personas/leo-app.jpg', alt: 'Photorealistic over-the-shoulder shot of Leo Park at a farmers market checking the SatSigner dashboard before paying a Bitcoin QR stall.' }
    ],
    accounts: [
      {
        name: 'My bitcoin',
        network: 'signet',
        balance: 83473,
        fiat: '83.47',
        fingerprint: 'e46a2d90',
        watchOnly: false,
        stats: [['5', 'Transactions'], ['4', 'Addresses'], ['3', 'Outputs'], ['0', 'Mempool']]
      }
    ],
    activity: {
      e46a2d90: [
        personaTx({ type: 'receive', label: 'Gift from dad', tags: ['family'], amount: 97418, fiat: '97.42', historical: '95.10', priceChange: '+2%', ago: 'Sep 28, 2026 · 1 month ago', txid: 'leo001aa11bb22cc33dd44ee55ff66778899aabbccddeeff00112233445566', conf: 4300, block: 913900, balance: 97418, fee: 140 }),
        personaTx({ type: 'receive', label: 'Allowance', tags: ['family'], amount: 12637, fiat: '12.64', ago: 'Oct 6, 2026 · 3 weeks ago', txid: 'leo002bb22cc33dd44ee55ff66778899aabbccddeeff001122334455667788', conf: 3200, block: 915000, balance: 110055, fee: 120 }),
        personaTx({ type: 'send', label: 'Pizza', tags: ['food'], amount: 17863, fiat: '17.86', ago: 'Oct 12, 2026 · 2 weeks ago', txid: 'leo003cc33dd44ee55ff66778899aabbccddeeff00112233445566778899', conf: 2400, block: 915800, balance: 92192, fee: 210 }),
        personaTx({ type: 'send', label: 'Bus', tags: ['transit'], amount: 3847, fiat: '3.85', ago: 'Oct 22, 2026 · 8 days ago', txid: 'leo004dd44ee55ff66778899aabbccddeeff00112233445566778899aabb', conf: 900, block: 917300, balance: 88345, fee: 160 }),
        personaTx({ type: 'receive', label: '', tags: [], amount: 2419, fiat: '2.42', ago: 'Oct 27, 2026 · 3 days ago', txid: 'leo005ee55ff66778899aabbccddeeff00112233445566778899aabbccdd', conf: 180, block: 918020, balance: 90764, fee: 90 }),
        personaTx({ type: 'send', label: 'Pizza', tags: ['food'], amount: 7291, fiat: '7.29', ago: 'Oct 29, 2026 · yesterday', txid: 'leo006ff66778899aabbccddeeff00112233445566778899aabbccddee', conf: 8, block: 918192, balance: 83473, fee: 180 })
      ]
    },
    nostr: {
      meName: 'leo',
      meExtra: { nip05: '', lud16: '', about: 'Learning self-custody. Dad helped with the seed.' },
      mnemonic: 'lemon paper river dad pizza bus pencil notebook window garden simple teach',
      contacts: [
        { name: 'Mina', about: 'Friend from school. Sent the Nostr invite.' }
      ],
      notes: [
        { me: true, id: 'n1', kind: 1, hours: 30, content: 'gm. figuring out this app. coins are on signet so it is ok if I mess up.' }
      ],
      zaps: [],
      files: [
        { name: 'avatar.png', ext: 'png', mime: 'image/png', category: 'image', size: 240112, days: 20 }
      ],
      calendar: [
        { title: 'Dad explains fees', days: 4, hours: 1, location: 'Kitchen table' }
      ],
      chats: [
        { contact: 0, lines: [
          { them: true, days: 2, text: 'Did you make the profile?' },
          { days: 1.5, text: 'Yeah. I only posted gm. Is that enough?' },
          { them: true, hours: 20, text: 'That is plenty. Do not post the seed words.' }
        ]}
      ],
      relays: ['wss://relay.damus.io', 'wss://relay.primal.net'],
      customRelays: [],
      sessions: [
        { name: 'Damus', relay: 'wss://relay.damus.io', status: 'connected', hours: 20 }
      ],
      cache: { ownNotes: 1, ownZaps: 0, feedNotes: 12, zapReceipts: 0, profiles: 2 },
      presets: [100, 500, 1000],
      oneTap: '100',
      autoApprove: false
    }
  },
  {
    id: 'agent',
    name: 'Samira Okafor',
    role: 'Agent operator',
    personality: 'Delegates the busywork, never the keys. Reviews every spend on her phone.',
    bio: 'Samira uses SatSigner as the human-in-the-loop boundary for Kestrel, her coding and bitcoin assistant. Kestrel only sees a watch-only operating account and a small capped allowance—it drafts PSBTs, batches invoices, and prepares Nostr events, then sends inline signature requests over NIP-17 chat for Samira to inspect and sign.',
    motivation: 'Let an agent handle routine bitcoin prep—fee checks, UTXO selection, invoices, and release signing—while keeping full visibility of her treasury and final signing authority strictly on her own device.',
    useCases: [
      'Watch-only scope & capped Lightning/Ark allowance for the agent',
      'Reviewing & signing agent-drafted PSBTs on the phone before broadcast',
      'NIP-17 encrypted agent chat with inline signature-request cards',
      'One-time NIP-46 bunker:// sessions scoped to a single task & kind allowlist'
    ],
    layers: [
      { layer: 'Lightning', name: 'Agent allowance', balance: 185000, detail: 'Capped budget · pay-per-call compute' },
      { layer: 'Ark', name: 'Operating VTXOs', balance: 300000, detail: '2 VTXOs · instant top-ups' },
      { layer: 'eCash', name: 'API mint', balance: 18400, detail: 'Cashu proofs for relays & Blossom' },
      { layer: 'Nostr', name: 'samira', detail: 'NIP-17 chat with Kestrel · one-time NIP-46 bunker' }
    ],
    dashboard: {
      network: 'signet',
      ark: {
        active: true,
        accountCount: 1,
        vtxoCount: 2,
        spendableSats: 275000,
        pendingSats: 25000,
        needsRefreshSats: 0,
        totalSats: 300000,
        txLabels: { labeled: 4, total: 4 }
      },
      lightning: {
        active: true,
        alias: 'Agent allowance',
        isConnected: true,
        channelCount: 2,
        balanceSats: 185000,
        localBalanceSats: 145000,
        remoteBalanceSats: 215000,
        onchainBalanceSats: 0,
        includedInTotal: true,
        txLabels: { labeled: 7, total: 7 }
      },
      ecash: {
        active: true,
        accountCount: 1,
        mintCount: 1,
        connectedMints: 1,
        mintStatuses: [true],
        balanceSats: 18400,
        includedInTotal: true,
        txLabels: { labeled: 3, total: 3 }
      },
      nostr: { active: true, alias: 'samira', relayConnected: true, nip46Sessions: 1, nip46Pending: 0 },
      branta: { active: true, mode: 'standard', verifiedCount: 3 },
      agentSessions: {
        active: true,
        summary: {
          latestPeerName: 'Kestrel',
          latestStatusLabel: 'Awaiting signature',
          pendingSignatures: 1,
          activeSessions: 1,
          workingCount: 0,
          lastReplyCostSats: 14
        }
      },
      explorer: {
        preferredNetwork: 'bitcoin',
        serverName: 'electrum.samira.internal',
        backend: 'electrum',
        serverPrivacy: 'own',
        connected: true
      },
      converter: {
        priceSource: 'remote',
        priceSourceLabel: 'mempool.space',
        energy: { configured: false }
      }
    },
    attacks: ['Prompt injection tricking the agent into drafting a bad output', 'A spoofed NIP-17 peer impersonating Kestrel with a blind sign request', 'Agent draining the capped allowance in a runaway tool loop', 'A leaked one-time bunker:// URI reused after the session ends'],
    fears: ['Rubber-stamping a PSBT without checking the recipient or fee', 'Exposing her full cold balance by leaking the wrong xpub to the agent', 'A stale bunker session staying authorized longer than the task'],
    tradeoffs: [
      'Manual approval bottleneck — anything above the small allowance waits on her phone',
      'The agent sees metadata (labels, amounts, peers) for every scoped account it touches',
      'Must actively inspect PSBT outputs and Nostr event kinds; convenience invites blind signing'
    ],
    images: [
      { src: '/imgs/studio/personas/samira-desk.jpg?v=2', alt: 'Photorealistic over-the-shoulder shot of Samira Okafor at her office desk, checking the Agent Allowance wallet on her phone.' },
      { src: '/imgs/studio/personas/samira-app.jpg?v=2', alt: 'Photorealistic close-up of Samira Okafor reviewing Kestrel’s NIP-17 signature requests and a 25,000 sat Lightning invoice on SatSigner.' }
    ],
    accounts: [
      {
        name: 'Agent allowance',
        network: 'signet',
        balance: 684500,
        fiat: '684.50',
        fingerprint: 'a9e041c2',
        watchOnly: false,
        stats: [['16', 'Transactions'], ['14', 'Addresses'], ['5', 'Outputs'], ['1200', 'Mempool']]
      },
      {
        name: 'Treasury (isolated)',
        network: 'signet',
        balance: 12400000,
        fiat: '12,400.00',
        fingerprint: '0f7c3318',
        watchOnly: true,
        stats: [['6', 'Transactions'], ['6', 'Addresses'], ['4', 'Outputs'], ['0', 'Mempool']]
      }
    ],
    activity: {
      a9e041c2: [
        personaTx({ type: 'receive', label: 'Initial allowance', tags: ['allowance'], amount: 95000, fiat: '95.00', historical: '64.06', priceChange: '+13%', ago: '10 months ago', txid: 'agent01aa11bb22cc33dd44ee55ff66778899aabbccddeeff00112233445566', conf: 43200, block: 849218, balance: 95000, fee: 180 }),
        personaTx({ type: 'receive', label: 'Q1 budget top-up', tags: ['allowance'], amount: 215000, fiat: '215.00', historical: '149.89', priceChange: '+10%', ago: '9 months ago', txid: 'agent02bb22cc33dd44ee55ff66778899aabbccddeeff001122334455667788', conf: 39400, block: 853018, balance: 310000, fee: 210 }),
        personaTx({ type: 'send', label: 'GPU cluster run', tags: ['compute'], amount: 84000, fiat: '84.00', historical: '56.30', priceChange: '+14%', ago: '8 months ago', txid: 'agent03cc33dd44ee55ff66778899aabbccddeeff00112233445566778899', conf: 36100, block: 856318, balance: 226000, fee: 320 }),
        personaTx({ type: 'send', label: 'Routstr inference', tags: ['compute'], amount: 58000, fiat: '58.00', historical: '45.62', priceChange: '-3%', ago: '7 months ago', txid: 'agent04dd44ee55ff66778899aabbccddeeff00112233445566778899aabb', conf: 33200, block: 859218, balance: 168000, fee: 190 }),
        personaTx({ type: 'receive', label: 'Audit bounty', tags: ['bounty'], amount: 145000, fiat: '145.00', historical: '113.33', priceChange: '-2%', ago: '7 months ago', txid: 'agent05ee55ff66778899aabbccddeeff00112233445566778899aabbccdd', conf: 29800, block: 862618, balance: 313000, fee: 240 }),
        personaTx({ type: 'receive', label: 'Allowance top-up', tags: ['allowance'], amount: 130000, fiat: '130.00', historical: '82.45', priceChange: '+20%', ago: '6 months ago', txid: 'agent06ff66778899aabbccddeeff00112233445566778899aabbccddeeff', conf: 26400, block: 866018, balance: 443000, fee: 170 }),
        personaTx({ type: 'send', label: 'Dedicated relay', tags: ['nostr'], amount: 148000, fiat: '148.00', historical: '86.62', priceChange: '+30%', ago: '5 months ago', txid: 'agent0700112233445566778899aabbccddeeff00112233445566778899aa', conf: 23200, block: 869218, balance: 295000, fee: 410 }),
        personaTx({ type: 'send', label: 'Blossom storage', tags: ['nostr'], amount: 42000, fiat: '42.00', historical: '27.03', priceChange: '+19%', ago: '4 months ago', txid: 'agent08112233445566778899aabbccddeeff00112233445566778899aabb', conf: 19600, block: 872818, balance: 253000, fee: 150 }),
        personaTx({ type: 'receive', label: 'Grant milestone', tags: ['bounty'], amount: 265000, fiat: '265.00', historical: '170.23', priceChange: '+19%', ago: '4 months ago', txid: 'agent092233445566778899aabbccddeeff00112233445566778899aabbcc', conf: 16400, block: 876018, balance: 518000, fee: 260 }),
        personaTx({ type: 'send', label: 'Routstr inference', tags: ['compute'], amount: 64000, fiat: '64.00', historical: '50.27', priceChange: '-3%', ago: '3 months ago', txid: 'agent1033445566778899aabbccddeeff00112233445566778899aabbccdd', conf: 13200, block: 879218, balance: 454000, fee: 180 }),
        personaTx({ type: 'send', label: 'Zap pool refill', tags: ['nostr'], amount: 31000, fiat: '31.00', ago: '2 months ago', txid: 'agent11445566778899aabbccddeeff00112233445566778899aabbccddee', conf: 9800, block: 882618, balance: 423000, fee: 140 }),
        personaTx({ type: 'receive', label: 'Client retainer', tags: ['revenue'], amount: 185000, fiat: '185.00', ago: '6 weeks ago', txid: 'agent125566778899aabbccddeeff00112233445566778899aabbccddeeff', conf: 6600, block: 885818, balance: 608000, fee: 220 }),
        personaTx({ type: 'send', label: 'Compute cluster', tags: ['compute'], amount: 92000, fiat: '92.00', ago: '3 weeks ago', txid: 'agent1366778899aabbccddeeff00112233445566778899aabbccddeeff00', conf: 3400, block: 889018, balance: 516000, fee: 290 }),
        personaTx({ type: 'receive', label: 'Bounty settlement', tags: ['bounty'], amount: 128500, fiat: '128.50', ago: '8 days ago', txid: 'agent14778899aabbccddeeff00112233445566778899aabbccddeeff0011', conf: 1200, block: 891218, balance: 644500, fee: 190 }),
        personaTx({ type: 'send', label: 'Relay host payout', tags: ['nostr'], amount: 25000, fiat: '25.00', ago: '3 days ago', txid: 'agent158899aabbccddeeff00112233445566778899aabbccddeeff001122', conf: 380, block: 892038, balance: 619500, fee: 282 }),
        personaTx({ type: 'receive', label: 'Allowance top-up', tags: ['allowance'], amount: 65000, fiat: '65.00', ago: '2 hours ago', txid: 'agent1699aabbccddeeff00112233445566778899aabbccddeeff00112233', conf: 12, block: 892406, balance: 684500, fee: 160 })
      ],
      '0f7c3318': [
        personaTx({ type: 'receive', label: 'Operating reserve', tags: ['treasury'], amount: 12400000, fiat: '12,400.00', ago: '2 months ago', txid: 'agent04dd44ee55ff66778899aabbccddeeff00112233445566778899aabb', conf: 8600, block: 883818, balance: 12400000, fee: 320 })
      ]
    },
    nostr: {
      meName: 'samira',
      meExtra: { nip05: 'samira@satsigner.com', lud16: 'samira@satsigner.com', about: 'Uses SatSigner to supervise Kestrel. Agent drafts PSBTs & events; phone holds the keys.' },
      mnemonic: 'agent orbit signal relay cipher budget token verify anchor session clock bridge',
      contacts: [
        { name: 'Kestrel', about: 'Coding & bitcoin assistant. Watch-only scope, capped allowance, requests signatures over NIP-17.', isAgent: true },
        { name: 'Routstr', about: 'Pay-per-request LLM inference gateway.' }
      ],
      notes: [
        { me: true, id: 'n1', kind: 1, hours: 6, content: 'Kestrel drafted the vendor payout PSBT and fee estimate. Verified recipient on phone and signed.' }
      ],
      zaps: [
        { id: 'z1', fromMe: true, to: 1, sats: 420, hours: 6, comment: 'Routstr inference session #04', note: 'n1', incoming: false }
      ],
      files: [
        { name: 'release-0.3.15.psbt', ext: 'psbt', mime: 'application/octet-stream', category: 'document', size: 2480, days: 1 }
      ],
      calendar: [
        { title: 'Rotate agent allowance cap', days: 2, hours: 1, location: 'NIP-17 session' }
      ],
      chats: [
        {
          contact: 0,
          sessionTitle: 'Relay host payout',
          agentState: {
            model: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic' },
            thinkingLevel: 'high',
            context: { tokens: 52400, window: 200000, autoCompact: true },
            tokens: { input: 52400, output: 3800, cacheRead: 38200, cacheWrite: 2900 },
            cacheHitRate: 0.729,
            spent: { amount: 420, partial: false },
            balance: { wallet: 185000, apiKeys: 18400, low: false },
            busy: false,
            sharedModel: true,
            updatedAtOffset: 12e4
          },
          lines: [
            { hours: 5, text: 'Draft a PSBT to pay the relay host 25,000 sats from the allowance account. Target 2 sat/vB.' },
            {
              them: true,
              hours: 4.5,
              text: 'PSBT ready (1 input, 2 outputs, 282 sat fee). Sent sign request card—no access to Treasury.',
              agent: {
                agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'high', used: ['claude-sonnet-4'] },
                agentCost: { amount: 28, partial: false, requests: 2, durationMs: 3400, tokens: { input: 11200, output: 640, cacheRead: 8400, cacheWrite: 900 } }
              }
            },
            { hours: 4, text: 'Verified address and change output. Signed and broadcast from phone.' },
            {
              them: true,
              hours: 1.2,
              text: 'Broadcast confirmed in mempool (a83f…91c2). Please sign the Blossom backup auth and release note below.',
              agent: {
                agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'medium', used: ['claude-sonnet-4'] },
                agentCost: { amount: 18, partial: false, requests: 1, durationMs: 1900, tokens: { input: 6100, output: 310, cacheRead: 4800, cacheWrite: 400 } }
              },
              signRequests: {
                label: 'Sign payout receipt & Blossom auth',
                highRisk: false,
                state: 'pending',
                items: [
                  {
                    id: 'sr-kestrel-blossom',
                    method: 'sign_event',
                    title: 'Blossom upload auth (kind 24242)',
                    lines: [
                      { label: 'Server', value: 'https://blossom.primal.net' },
                      { label: 'SHA-256', value: '9b4e1a8f…7c2d08' }
                    ],
                    params: ['{"kind":24242,"created_at":1792508400,"tags":[["t","upload"],["x","9b4e1a8f2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7c2d08"]],"content":"Upload release-0.3.15.psbt"}']
                  },
                  {
                    id: 'sr-kestrel-note',
                    method: 'sign_event',
                    title: 'Public note (kind 1)',
                    lines: [
                      { label: 'Content', value: 'Relay host payout settled (25,000 sats, tx a83f…91c2).' }
                    ],
                    params: ['{"kind":1,"created_at":1792508401,"tags":[],"content":"Relay host payout settled (25,000 sats, tx a83f…91c2)."}']
                  }
                ]
              }
            },
            {
              them: true,
              hours: 0.4,
              text: 'Inference token balance is running low for the next audit pass. Pay this Lightning invoice to top up API tokens.',
              agent: {
                agentModel: { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', provider: 'anthropic', thinkingLevel: 'low', used: ['claude-sonnet-4'] },
                agentCost: { amount: 9, partial: false, requests: 1, durationMs: 1100, tokens: { input: 3400, output: 190, cacheRead: 2900, cacheWrite: 0 } }
              },
              paymentRequest: {
                kind: 'lightning',
                amountSats: 25000,
                description: 'More inference tokens · Routstr API top-up',
                invoice: 'lnbc250u1pj9demo0kestrel0tokens0topup0satsigner0nip170q8w4e6r8t0y2u4i6o8p0a2s4d6f8g0h2j4k6l8',
                network: 'bitcoin',
                expiresInMinutes: 45
              }
            }
          ]
        }
      ],
      relays: ['wss://relay.damus.io', 'wss://relay.primal.net', 'wss://auth.nostr1.com'],
      customRelays: [],
      sessions: [
        { name: 'Kestrel (one-time)', relay: 'wss://auth.nostr1.com', status: 'connected', hours: 4 }
      ],
      cache: { ownNotes: 1, ownZaps: 1, feedNotes: 8, zapReceipts: 1, profiles: 3 },
      presets: [100, 500, 2100],
      oneTap: '',
      autoApprove: false
    }
  }
]

function personaWhen(spec) {
  const base = typeof noNow === 'number' ? noNow : Date.UTC(2026, 9, 20, 15, 0)
  if (spec.at) return spec.at
  if (spec.atOffset) return base - spec.atOffset
  if (spec.days) return base - spec.days * 864e5
  if (spec.hours) return base - spec.hours * 36e5
  return base
}

function materializePersona(persona) {
  const spec = persona.nostr
  const me = {
    ...noPerson(spec.meName, spec.meExtra),
    nsec: noBech('nsec', spec.meName + persona.id),
    mnemonic: spec.mnemonic,
    picture: personaShot(persona).src,
    pictureAlt: personaShot(persona).alt
  }
  const contacts = spec.contacts.map((c) => noPerson(c.name, c))
  const notes = spec.notes.map((n) => ({
    id: n.id,
    author: n.me ? me : contacts[n.contact],
    kind: n.kind || 1,
    at: personaWhen(n),
    content: n.content,
    reply: Boolean(n.reply)
  }))
  const zaps = (spec.zaps || []).map((z) => ({
    id: z.id,
    from: z.fromMe ? me : contacts[z.from],
    to: z.incoming ? me : contacts[z.to],
    sats: z.sats,
    at: personaWhen(z),
    comment: z.comment || '',
    note: z.note,
    incoming: z.incoming
  }))
  const files = (spec.files || []).map((f) => ({
    ...f,
    at: noNow - (f.days || 1) * 864e5,
    sha256: demoTxid('blossom' + persona.id + f.name)
  }))
  const calendar = (spec.calendar || []).map((ev) => ({
    title: ev.title,
    start: noNow + (ev.days || 1) * 864e5,
    end: ev.hours ? noNow + (ev.days || 1) * 864e5 + ev.hours * 36e5 : undefined,
    location: ev.location
  }))
  const chats = {}
  const chatMeta = {}
  const unread = {}
  ;(spec.chats || []).forEach((thread) => {
    const person = contacts[thread.contact]
    chats[person.npub] = thread.lines.map((line, idx) => ({
      id: `${persona.id}-msg-${idx}`,
      from: line.them ? person.npub : me.npub,
      text: line.text,
      at: personaWhen(line),
      ...(line.agent ? { agent: line.agent } : {}),
      ...(line.paymentRequest ? { paymentRequest: { ...line.paymentRequest } } : {}),
      ...(line.signRequests
        ? { signRequests: { ...line.signRequests, items: line.signRequests.items.map((it) => ({ ...it })) } }
        : {})
    }))
    if (thread.sessionTitle || thread.agentState) {
      const base = typeof noNow === 'number' ? noNow : Date.UTC(2026, 9, 20, 15, 0)
      chatMeta[person.npub] = {
        sessionTitle: thread.sessionTitle || '',
        agentState: thread.agentState
          ? {
              ...thread.agentState,
              updatedAt: thread.agentState.updatedAt || base - (thread.agentState.updatedAtOffset || 12e4)
            }
          : null
      }
    }
    if (thread.unread) unread[person.npub] = thread.unread
  })
  const sessions = (spec.sessions || []).map((s) => ({
    name: s.name,
    relay: s.relay,
    status: s.status,
    lastActive: personaWhen(s)
  }))
  return { me, contacts, notes, zaps, files, calendar, chats, chatMeta, unread, sessions }
}

function replaceList(list, next) {
  list.splice(0, list.length, ...next)
}

function personaLabels(persona) {
  const labels = []
  Object.values(persona.activity).forEach((txs) => {
    txs.forEach((tx) => {
      if (tx.label && !labels.includes(tx.label)) labels.push(tx.label)
    })
  })
  return labels
}

let activePersonaId = 'cold'
// Bumped on every persona switch so timers started under the old persona can tell they are stale.
let personaGeneration = 0

function getActivePersona() {
  return STUDIO_PERSONAS.find((p) => p.id === activePersonaId) || STUDIO_PERSONAS[0]
}

function applyPersona(id, options) {
  const persona = STUDIO_PERSONAS.find((p) => p.id === id) || STUDIO_PERSONAS[0]
  const opts = options || {}
  const built = materializePersona(persona)
  activePersonaId = persona.id
  personaGeneration += 1
  if (persona.dashboard?.explorer?.preferredNetwork && typeof explorerDashNetwork !== 'undefined') {
    explorerDashNetwork = persona.dashboard.explorer.preferredNetwork
  }

  replaceList(accounts, persona.accounts.map((a) => ({ ...a, stats: a.stats.map((row) => row.slice()) })))
  Object.keys(activity).forEach((key) => delete activity[key])
  Object.entries(persona.activity).forEach(([fingerprint, txs]) => { activity[fingerprint] = txs.slice() })
  openAccountData = accounts[0]

  Object.keys(noMe).forEach((key) => delete noMe[key])
  Object.assign(noMe, built.me)
  replaceList(noContacts, built.contacts)
  replaceList(noNotes, built.notes)
  replaceList(noZaps, built.zaps)
  replaceList(noFiles, built.files)
  replaceList(noCalendar, built.calendar)

  const spec = persona.nostr
  noState.peer = built.contacts[0] ? built.contacts[0].npub : noMe.npub
  noState.contact = noState.peer
  noState.note = built.notes[0] ? built.notes[0].id : ''
  noState.zap = built.zaps[0] ? built.zaps[0].id : ''
  noState.file = built.files[0] ? built.files[0].sha256 : ''
  noState.chatThreads = []
  noState.chatExpandedSign = {}
  noState.chats = built.chats
  noState.chatMeta = built.chatMeta
  noState.unread = built.unread
  noState.profile = {
    displayName: noMe.name,
    picture: noMe.picture || '',
    banner: '',
    nip05: noMe.nip05,
    lud16: noMe.lud16
  }
  noState.relays = spec.relays.slice()
  noState.customRelays = spec.customRelays.slice()
  noState.sessions = built.sessions
  noState.cache = Object.assign({}, spec.cache)
  noState.presets = spec.presets.slice()
  noState.oneTap = spec.oneTap
  noState.autoApprove = spec.autoApprove
  noState.liked = {}
  noState.reposted = {}
  noState.bookmarked = {}

  if (!opts.silent) {
    try { localStorage.setItem('studio-persona', persona.id) } catch (err) { /* private mode */ }
  }
  const picker = document.getElementById('persona-picker')
  if (picker && picker.value !== persona.id) picker.value = persona.id

  if (!opts.quiet && typeof routeId === 'string') refreshPersonaView()
  return persona
}

function refreshPersonaView() {
  const kitOpen = !document.getElementById('view-kit')?.hidden
  if (kitOpen && typeof kitCurrent !== 'undefined' && kitCurrent && typeof kitScreens !== 'undefined' && kitScreens[kitCurrent]) {
    openKitScreen(kitCurrent)
    return
  }
  if (routeId === 'accounts' && typeof renderAccounts === 'function') {
    renderAccounts()
    return
  }
  if ((routeId === 'account' || routeId === 'coins' || routeId === 'chart') && typeof renderAccount === 'function') {
    openAccountData = accounts[0]
    renderAccount()
    return
  }
  if (typeof go === 'function' && routeId) go(routeId)
}

function personaIdFromLocation() {
  const q = new URLSearchParams(location.search).get('persona')
  if (q && STUDIO_PERSONAS.some((p) => p.id === q)) return q
  try {
    const saved = localStorage.getItem('studio-persona')
    if (saved && STUDIO_PERSONAS.some((p) => p.id === saved)) return saved
  } catch (err) { /* ignore */ }
  return 'cold'
}

function mountPersonaPicker() {
  const picker = document.getElementById('persona-picker')
  if (!picker || picker.dataset.ready) return
  picker.dataset.ready = '1'
  picker.innerHTML = STUDIO_PERSONAS.map((p) => `<option value="${p.id}">${p.role}</option>`).join('')
  picker.value = activePersonaId
  picker.addEventListener('change', () => applyPersona(picker.value))
}

const PERSONA_LAYER_ICONS = {
  Bitcoin: 'bitcoin',
  Lightning: 'lightning',
  Ark: 'triangle',
  eCash: 'eCash',
  Nostr: 'nostr'
}

function renderPersonaLayerIcon(layer) {
  const iconName = PERSONA_LAYER_ICONS[layer] || 'bitcoin'
  return `<span class="dash-persona-layer-icon" title="${ss.esc(layer)}" aria-label="${ss.esc(layer)}">${ss.icon(iconName, { size: 14 })}</span>`
}

function renderPersonasPage() {
  const root = document.getElementById('personas-view')
  if (!root) return
  root.innerHTML = `
    <section class="dash-personas" aria-label="Demo personas">
      <div class="dash-persona-grid">
        ${STUDIO_PERSONAS.map((p) => {
          const labels = personaLabels(p)
          const btcWallets = p.accounts.map((a) => {
            const kind = a.watchOnly ? 'Watch-only' : a.multisig ? 'Multisig' : 'Spending'
            return `<li>${renderPersonaLayerIcon('Bitcoin')}<div class="dash-persona-wallet-body"><strong>${ss.esc(a.name)}</strong> <code>${a.fingerprint}</code> <span>${a.balance.toLocaleString('en-US')} sats · ${kind}</span></div></li>`
          })
          const layerWallets = (p.layers || []).map((l) => {
            const amt = typeof l.balance === 'number' ? `${l.balance.toLocaleString('en-US')} sats · ` : ''
            return `<li>${renderPersonaLayerIcon(l.layer)}<div class="dash-persona-wallet-body"><strong>${ss.esc(l.name)}</strong> <span>${amt}${ss.esc(l.detail)}</span></div></li>`
          })
          const wallets = btcWallets.concat(layerWallets).join('')
          const shot = personaShot(p)
          const dots = p.images.map((img, i) => `<button type="button" class="dash-persona-dot${i === (p.shot || 0) ? ' is-on' : ''}" data-shot="${i}" aria-label="Portrait ${i + 1} of ${p.images.length}"></button>`).join('')
          return `<article class="dash-persona" data-persona="${p.id}">
            <div class="dash-persona-slider">
              <img src="${ss.esc(shot.src)}" alt="${ss.esc(shot.alt)}">
              <button type="button" class="dash-persona-nav is-prev" data-nudge="-1" aria-label="Previous portrait"></button>
              <button type="button" class="dash-persona-nav is-next" data-nudge="1" aria-label="Next portrait"></button>
              <div class="dash-persona-dots">${dots}</div>
            </div>
            <div class="dash-persona-id">
              <p class="dash-persona-role">${ss.esc(p.role)}</p>
              <h3>${ss.esc(p.name)}</h3>
            </div>
            <p class="dash-persona-personality">${ss.esc(p.personality)}</p>
            <p class="dash-persona-bio">${ss.esc(p.bio)}</p>
            <div class="dash-persona-block">
              <h4>Motivation</h4>
              <p>${ss.esc(p.motivation)}</p>
            </div>
            <div class="dash-persona-block">
              <h4>Use cases</h4>
              <ul class="dash-persona-points">${(p.useCases || []).map((item) => `<li>${ss.esc(item)}</li>`).join('')}</ul>
            </div>
            <div class="dash-persona-block">
              <h4>Attack vectors</h4>
              <ul class="dash-persona-points">${p.attacks.map((item) => `<li>${ss.esc(item)}</li>`).join('')}</ul>
            </div>
            <div class="dash-persona-block">
              <h4>Fears</h4>
              <ul class="dash-persona-points">${p.fears.map((item) => `<li>${ss.esc(item)}</li>`).join('')}</ul>
            </div>
            <div class="dash-persona-block">
              <h4>Tradeoffs</h4>
              <ul class="dash-persona-points">${(p.tradeoffs || []).map((item) => `<li>${ss.esc(item)}</li>`).join('')}</ul>
            </div>
            <div class="dash-persona-block">
              <h4>Wallets &amp; layers</h4>
              <ul class="dash-persona-wallets">${wallets}</ul>
            </div>
            <div class="dash-persona-block">
              <h4>Labels</h4>
              <p class="dash-persona-labels">${labels.map((l) => `<span>${ss.esc(l)}</span>`).join('')}</p>
            </div>
            <button type="button" data-load-persona="${p.id}">Load in prototype</button>
          </article>`
        }).join('')}
      </div>
    </section>`
  root.addEventListener('click', (e) => {
    const nudge = e.target.closest('[data-nudge], [data-shot]')
    if (nudge) {
      const card = nudge.closest('[data-persona]')
      const persona = STUDIO_PERSONAS.find((p) => p.id === card.dataset.persona)
      const count = persona.images.length
      const current = persona.shot || 0
      persona.shot = nudge.dataset.shot != null ? +nudge.dataset.shot : (current + +nudge.dataset.nudge + count) % count
      const shot = personaShot(persona)
      const frame = card.querySelector('.dash-persona-slider img')
      frame.src = shot.src
      frame.alt = shot.alt
      card.querySelectorAll('[data-shot]').forEach((dot) => dot.classList.toggle('is-on', +dot.dataset.shot === persona.shot))
      if (activePersonaId === persona.id) {
        noMe.picture = shot.src
        noMe.pictureAlt = shot.alt
        if (typeof noState !== 'undefined') noState.profile.picture = shot.src
      }
      return
    }
    const load = e.target.closest('[data-load-persona]')
    if (!load) return
    applyPersona(load.dataset.loadPersona)
    if (typeof setView === 'function') setView('prototype', true)
  })
}

mountPersonaPicker()
applyPersona(personaIdFromLocation())
renderPersonasPage()
