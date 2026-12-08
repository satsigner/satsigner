/* Release 0.3.15 screens — ports the new routes added in apps/mobile through 0.3.15:
   - converter/time.tsx (Time converter + world clock + timezone map)
   - settings/features/branta.tsx (Branta payee verification)
   - settings/changePin.tsx
   - settings/design/{components,dashboards,features,features/[feature],typography}.tsx
   - signer/ark/account/[id]/{exits,swap,settings/onchain,vtxo/[vtxoId]}.tsx
   - signer/bitcoin/account/[id]/{search,settings/nostr/message/[messageId],transaction/[txid]/feeReplacement}.tsx
   - signer/bitcoin/account/add/(common)/import/wif/[keyIndex].tsx
   - signer/nostr/account/[npub]/calendar/{calendars,edit,event}.tsx
   - signer/nostr/account/[npub]/chat/message/[messageId].tsx
   - signer/nostr/account/[npub]/pow.tsx
   Fixture data only. Registered with registerScreen() from screens.js. */

const r15State = {
  // Time converter
  blockTarget: 895000,
  direction: 'future',
  cities: [
    { id: 'utc', city: 'UTC', zone: 'UTC', time: '14:20', date: 'Thu, Dec 10', home: true },
    { id: 'nyc', city: 'New York', zone: 'EST · UTC-5', time: '09:20', date: 'Thu, Dec 10', home: false },
    { id: 'tyo', city: 'Tokyo', zone: 'JST · UTC+9', time: '23:20', date: 'Thu, Dec 10', home: false }
  ],
  // Branta
  brantaMode: 'ask',
  brantaLogos: false,
  // Design dashboards
  dashTab: 'signer',
  dashEmpty: false,
  // Design features
  designFeature: 'branta',
  // Ark swap
  swapTab: 'toArk',
  swapAmount: '50000',
  // Bitcoin search
  searchQuery: '',
  searchScope: 'all',
  // Nostr PoW
  powDifficulty: 16,
  // Nostr calendar
  calendars: [
    { id: 'cal-1', name: 'Bitcoin Meetups', count: 4, subscribed: true },
    { id: 'cal-2', name: 'Developer Calls', count: 2, subscribed: true },
    { id: 'cal-3', name: 'Conferences 2026', count: 5, subscribed: false }
  ],
  rsvpStatus: 'accepted'
}

// --- Converter: Time (converter/time.tsx) -----------------------------------------

registerScreen('converter-time', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/converter/time.tsx',
  title: () => t('navigation.item.time'),
  back: 'converter',
  render: () => {
    const tipHeight = 892418
    const deltaBlocks = Math.abs(r15State.blockTarget - tipHeight)
    const minutes = deltaBlocks * 10
    const hours = (minutes / 60).toFixed(1)
    const days = (minutes / 1440).toFixed(2)
    const weeks = (minutes / 10080).toFixed(2)
    return ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.dashboardCard({ tone: 'accent' },
        ss.dashboardHeader({ icon: ss.icon('chaintip', { size: 14 }), label: 'Chain tip', trailing: ss.dashboardChip({}, '#892,418') }),
        ss.dashboardAmount({ value: r15State.blockTarget.toLocaleString('en-US'), unit: 'target block', variant: 'primary' }),
        ss.dashboardMeta({}, r15State.direction === 'past' ? 'Mined around Nov 22, 2026' : 'Expected around Dec 28, 2026')),
      ss.hstack({ gap: 'sm' },
        ss.button({ label: 'Past', variant: r15State.direction === 'past' ? 'secondary' : 'outline', data: { 'r15-dir': 'past' }, style: 'flex:1;height:42px' }),
        ss.button({ label: 'Future', variant: r15State.direction === 'future' ? 'secondary' : 'outline', data: { 'r15-dir': 'future' }, style: 'flex:1;height:42px' })),
      ss.textInput({ value: String(r15State.blockTarget), placeholder: 'Block height', inputMode: 'numeric', id: 'r15-block-input' }),
      `<div class="ss-dash-band-pair">
        ${ss.dashboardCard({}, ss.dashboardStat({ label: 'Minutes', value: minutes.toLocaleString('en-US'), variant: 'secondary' }))}
        ${ss.dashboardCard({}, ss.dashboardStat({ label: 'Hours', value: hours, variant: 'secondary' }))}
        ${ss.dashboardCard({}, ss.dashboardStat({ label: 'Days', value: days, variant: 'secondary' }))}
        ${ss.dashboardCard({}, ss.dashboardStat({ label: 'Weeks', value: weeks, variant: 'secondary' }))}
      </div>`,
      ss.vstack({ gap: 'sm' },
        ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Time zone map'),
        ss.timeZoneMap({})),
      ss.vstack({ gap: 'sm' },
        ss.hstack({ justifyBetween: true },
          ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'World clock'),
          ss.dashboardChip({ clickable: true, id: 'r15-add-city' }, '+ Add city')),
        ...r15State.cities.map(
          (c) =>
            `<div class="ss-world-clock-row${c.home ? ' is-home' : ''}">${ss.hstack({ justifyBetween: true },
              ss.hstack({ gap: 'xs' }, ss.text({ weight: 'medium' }, c.city), c.home ? ss.icon('home', { size: 12 }) : ''),
              ss.text({ size: 'lg', weight: 'light' }, c.time))}${ss.hstack({ justifyBetween: true },
              ss.text({ size: 'xs', color: 'muted' }, c.zone),
              ss.text({ size: 'xs', color: 'muted' }, c.date))}</div>`
        )))
  },
  bind: (body) => {
    body.querySelectorAll('[data-r15-dir]').forEach((btn) => {
      btn.onclick = () => {
        r15State.direction = btn.dataset.r15Dir
        r15State.blockTarget = r15State.direction === 'past' ? 890000 : 895000
        openKitScreen('converter-time')
      }
    })
    const input = body.querySelector('#r15-block-input input')
    if (input) {
      input.onchange = () => {
        const n = parseInt(input.value.replace(/\D/g, ''), 10)
        if (n > 0) {
          r15State.blockTarget = n
          openKitScreen('converter-time')
        }
      }
    }
    const add = body.querySelector('#r15-add-city')
    if (add) {
      add.onclick = () => {
        if (!r15State.cities.some((c) => c.id === 'lis')) {
          r15State.cities.push({ id: 'lis', city: 'Lisbon', zone: 'WET · UTC+0', time: '14:20', date: 'Thu, Dec 10', home: false })
          openKitScreen('converter-time')
        } else {
          ss.toast('Lisbon already added')
        }
      }
    }
  }
})

// --- Settings: Branta (settings/features/branta.tsx) ------------------------------

registerScreen('settings-features-branta', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/features/branta.tsx',
  title: () => 'Branta',
  back: 'settings-features',
  render: () =>
    ss.vstack({ gap: 'lg', style: 'padding-bottom:32px' },
      ss.text({ color: 'muted' }, 'Branta checks a recipient address or invoice against verified merchant records before you send. Lookups are opt-in and off by default.'),
      ss.vstack({ gap: 'xs' },
        ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Lookup mode'),
        ss.radio({ variant: 'outline', label: 'Off', group: 'branta-mode', selected: r15State.brantaMode === 'off', data: { 'branta-mode': 'off' } }),
        ss.radio({ variant: 'outline', label: 'Ask before each lookup', group: 'branta-mode', selected: r15State.brantaMode === 'ask', data: { 'branta-mode': 'ask' } }),
        ss.radio({ variant: 'outline', label: 'Always verify on send', group: 'branta-mode', selected: r15State.brantaMode === 'always', data: { 'branta-mode': 'always' } })),
      ss.checkbox({ label: 'Allow loading merchant logos', selected: r15State.brantaLogos, id: 'r15-branta-logos' }),
      ss.vstack({ gap: 'xs' },
        ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Preview'),
        ss.brantaPayee({ name: 'Bull Bitcoin', detail: 'guardrail.branta.pro · zk-verified', status: 'Verified' }))),
  bind: (body) => {
    body.querySelectorAll('[data-branta-mode]').forEach((el) => {
      el.onclick = () => {
        r15State.brantaMode = el.dataset.brantaMode
        openKitScreen('settings-features-branta')
      }
    })
    const logos = body.querySelector('#r15-branta-logos')
    if (logos) {
      logos.onclick = () => {
        r15State.brantaLogos = !r15State.brantaLogos
        openKitScreen('settings-features-branta')
      }
    }
  }
})

// --- Settings: Change PIN (settings/changePin.tsx) --------------------------------

registerScreen('settings-change-pin', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/changePin.tsx',
  title: () => t('settings.security.changePin'),
  back: 'settings-security',
  render: () =>
    ss.vstack({ gap: 'lg', itemsCenter: true, style: 'padding-top:32px' },
      ss.text({ size: 'lg', uppercase: true, center: true }, 'Enter current PIN'),
      ss.text({ color: 'muted', center: true }, 'Verify your existing PIN before setting a new one.'),
      ss.hstack({ gap: 'sm' }, ...[0, 1, 2, 3].map(() => `<div style="width:52px;height:52px;border:1px solid var(--gray-700);border-radius:3px;background:var(--gray-900);display:flex;align-items:center;justify-content:center;font-size:20px">•</div>`)),
      ss.button({ label: t('common.continue'), variant: 'secondary', id: 'r15-pin-next' }),
      ss.button({ label: t('common.cancel'), variant: 'ghost', go: 'settings-security' })),
  bind: (body) => {
    body.querySelector('#r15-pin-next').onclick = () => {
      ss.toast('PIN updated (fixture)')
      go('settings-security')
    }
  }
})

// --- Settings › Design sub-routes -------------------------------------------------

registerScreen('settings-design-dashboards', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/design/dashboards.tsx',
  title: () => 'Dashboards',
  back: 'settings-design',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.hstack({ gap: 'xs' },
        ['signer', 'explorer', 'converter'].map((tab) =>
          ss.dashboardChip({ clickable: true, active: r15State.dashTab === tab, data: { 'dash-tab': tab } }, tab.toUpperCase())
        )),
      typeof renderDashboardHome === 'function' ? renderDashboardHome(r15State.dashTab) : ss.text({ color: 'muted' }, 'Dashboard preview')),
  bind: (body) => {
    body.querySelectorAll('[data-dash-tab]').forEach((el) => {
      el.onclick = () => {
        r15State.dashTab = el.dataset.dashTab
        openKitScreen('settings-design-dashboards')
      }
    })
  }
})

registerScreen('settings-design-components', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/design/components.tsx',
  title: () => 'Components',
  back: 'settings-design',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Buttons'),
      ss.button({ label: 'Primary', variant: 'default' }),
      ss.button({ label: 'Secondary', variant: 'secondary' }),
      ss.button({ label: 'Outline', variant: 'outline' }),
      ss.button({ label: 'Elevated', variant: 'elevated' }),
      ss.separator(),
      ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'New 0.3.15 components'),
      ss.brantaPayee({ name: 'Bull Bitcoin', detail: 'Verified merchant', status: 'Verified' }),
      ss.hstack({ gap: 'md' }, ss.txTypeIcon({ type: 'receive', size: 20 }), ss.text({}, 'Incoming (muted)'), ss.txTypeIcon({ type: 'send', size: 20 }), ss.text({}, 'Outgoing (muted)')),
      ss.receiveShareCard({ address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', label: 'Hardware backup', amount: '250,000 sats', payjoin: true, size: 140 }))
})

registerScreen('settings-design-typography', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/design/typography.tsx',
  title: () => 'Typography',
  back: 'settings-design',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Geist type scale'),
      ...['5xl', '3xl', '2xl', 'xl', 'lg', 'md', 'sm', 'xs', 'xxs'].map((sz) =>
        ss.hstack({ justifyBetween: true }, ss.text({ size: sz, weight: sz === '5xl' || sz === '3xl' ? 'light' : 'regular' }, '21,000,000 sats'), ss.text({ size: 'xs', color: 'muted' }, sz))
      ),
      ss.separator(),
      ss.text({ type: 'mono', size: 'sm' }, 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'))
})

const R15_DESIGN_FEATURES = [
  ['branta', 'Branta payee verification', 'Payee lookup, consent modal, and verified merchant card'],
  ['nostr-calendar', 'Nostr Calendar (NIP-52)', 'Month view, event detail, RSVP, and calendar list'],
  ['nostr-chat-sessions', 'Nostr Chat sessions', 'Grouped peer sessions, agent spend bar, and PSBT/sign requests'],
  ['send-sync-warning', 'Send sync warning', 'Modal shown when wallet sync is stale before building a tx']
]

registerScreen('settings-design-features', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/design/features/index.tsx',
  title: () => 'Feature previews',
  back: 'settings-design',
  render: () =>
    ss.vstack({ gap: 'none' },
      ...R15_DESIGN_FEATURES.map(([key, title, desc]) =>
        ss.settingsCard({ title, description: desc, data: { 'design-feature': key } })
      )),
  bind: (body) => {
    body.querySelectorAll('[data-design-feature]').forEach((el) => {
      el.onclick = () => {
        r15State.designFeature = el.dataset.designFeature
        go('settings-design-feature')
      }
    })
  }
})

registerScreen('settings-design-feature', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/settings/design/features/[feature].tsx',
  title: () => (R15_DESIGN_FEATURES.find((f) => f[0] === r15State.designFeature) || R15_DESIGN_FEATURES[0])[1],
  back: 'settings-design-features',
  render: () => {
    if (r15State.designFeature === 'nostr-calendar') {
      return ss.vstack({ gap: 'md' },
        ss.dashboardCard({ go: 'nostr-calendar-event' },
          ss.dashboardHeader({ icon: ss.icon('calendar', { size: 14 }), label: 'NIP-52 Event' }),
          ss.text({ size: 'lg', weight: 'medium' }, 'Bitcoin Dev Call #48'),
          ss.text({ size: 'xs', color: 'muted' }, 'Thu, Dec 10 · 18:00 UTC · Online')))
    }
    if (r15State.designFeature === 'nostr-chat-sessions') {
      return ss.vstack({ gap: 'md' },
        `<div class="ss-chat-session-bar"><span>Agent · Working…</span><span>420 sats spent · 12,500 bal</span></div>`,
        `<div class="ss-chat-sign-card">${ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Signature request')}${ss.text({ size: 'sm' }, 'Sign kind 1 note via NIP-46 session')}${ss.hstack({ gap: 'sm' }, ss.button({ label: 'Sign', variant: 'secondary', style: 'height:38px' }), ss.button({ label: 'Reject', variant: 'outline', style: 'height:38px' }))}</div>`)
    }
    if (r15State.designFeature === 'send-sync-warning') {
      return ss.vstack({ gap: 'md' },
        ss.dashboardCard({ tone: 'warning' },
          ss.dashboardHeader({ label: 'Wallet not synced' }),
          ss.text({ size: 'sm' }, 'Your UTXO set was last checked 3 days ago. Syncing first prevents double-spend errors.'),
          ss.hstack({ gap: 'sm', style: 'margin-top:12px' },
            ss.button({ label: 'Sync now', variant: 'secondary', style: 'height:40px' }),
            ss.button({ label: 'Continue anyway', variant: 'outline', style: 'height:40px' }))))
    }
    return ss.vstack({ gap: 'md' },
      ss.brantaPayee({ name: 'Bull Bitcoin', detail: 'Verified via Branta Guardrail', status: 'Verified' }),
      ss.button({ label: 'Open Branta settings', variant: 'outline', go: 'settings-features-branta' }))
  }
})

// --- Ark new routes (exits, swap, onchain settings, vtxo detail) ------------------

registerScreen('ark-exits', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/ark/account/[id]/exits.tsx',
  title: () => 'Unilateral exits',
  back: 'ark-account',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.text({ color: 'muted' }, 'Exit VTXOs directly to Bitcoin L1 without the Ark server.'),
      ss.dashboardCard({},
        ss.dashboardHeader({ label: 'Active exit', trailing: ss.dashboardChip({}, '3 / 6 confs') }),
        ss.dashboardAmount({ value: kitMask('150,000'), unit: 'sats', variant: 'primary' }),
        ss.dashboardMeta({ tone: 'faint' }, 'Claimable after block #892,560')),
      ss.button({ label: 'Start unilateral exit', variant: 'outline', id: 'r15-exit-start' })),
  bind: (body) => {
    body.querySelector('#r15-exit-start').onclick = () => ss.toast('Exit queued (fixture)')
  }
})

registerScreen('ark-swap', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/ark/account/[id]/swap.tsx',
  title: () => 'Swap',
  back: 'ark-account',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.hstack({ gap: 'sm' },
        ss.button({ label: 'L1 → Ark', variant: r15State.swapTab === 'toArk' ? 'secondary' : 'outline', data: { 'swap-tab': 'toArk' }, style: 'flex:1;height:44px' }),
        ss.button({ label: 'Ark → L1', variant: r15State.swapTab === 'toL1' ? 'secondary' : 'outline', data: { 'swap-tab': 'toL1' }, style: 'flex:1;height:44px' })),
      ss.textInput({ value: r15State.swapAmount, placeholder: 'Amount in sats', inputMode: 'numeric' }),
      ss.detailsList({ columns: 2, items: [['Estimated fee', '420', { unit: 'sats' }], ['Settlement', 'Next round']] }),
      ss.button({ label: 'Create swap', variant: 'secondary', id: 'r15-swap-go' })),
  bind: (body) => {
    body.querySelectorAll('[data-swap-tab]').forEach((el) => {
      el.onclick = () => {
        r15State.swapTab = el.dataset.swapTab
        openKitScreen('ark-swap')
      }
    })
    body.querySelector('#r15-swap-go').onclick = () => ss.toast('Swap job created (fixture)')
  }
})

registerScreen('ark-settings-onchain', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/ark/account/[id]/settings/onchain.tsx',
  title: () => 'On-chain wallet',
  back: 'ark-settings',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.detailsList({ columns: 2, items: [['On-chain balance', kitMask('125,000'), { unit: 'sats' }], ['Pending board', kitMask('0'), { unit: 'sats' }]] }),
      ss.checkbox({ label: 'Use internal Bark on-chain wallet', selected: true }),
      ss.button({ label: 'Board funds to Ark', variant: 'secondary', go: 'ark-board' }),
      ss.button({ label: 'Drain on-chain wallet', variant: 'outline', id: 'r15-drain' })),
  bind: (body) => {
    body.querySelector('#r15-drain').onclick = () => ss.toast('Drain prepared (fixture)')
  }
})

registerScreen('ark-vtxo', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/ark/account/[id]/vtxo/[vtxoId].tsx',
  title: () => 'VTXO',
  back: 'ark-account',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.dashboardCard({ tone: 'elevated' },
        ss.dashboardHeader({ label: 'Spendable VTXO', trailing: ss.dashboardChip({}, '28d left') }),
        ss.dashboardAmount({ value: kitMask('210,000'), unit: 'sats', variant: 'hero' }),
        ss.dashboardMeta({}, 'Expires at block #896,450')),
      ss.detailsList({ columns: 1, items: [['Outpoint', 'a8f1…39c2:0'], ['Policy', 'Ark VTXO · Taproot'], ['Origin', 'Round #14,209']] }),
      ss.button({ label: 'Refresh VTXO', variant: 'secondary', id: 'r15-vtxo-refresh' }),
      ss.button({ label: 'Unilateral exit', variant: 'outline', go: 'ark-exits' })),
  bind: (body) => {
    body.querySelector('#r15-vtxo-refresh').onclick = () => ss.toast('VTXO refresh requested (fixture)')
  }
})

// --- Bitcoin new routes (search, nostr message detail, feeReplacement, import WIF) -

registerScreen('account-search', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/[id]/search.tsx',
  title: () => t('common.search'),
  back: 'account',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.textInput({ value: r15State.searchQuery, placeholder: 'Search labels, txids, addresses…', id: 'r15-search-in' }),
      ss.hstack({ gap: 'xs' },
        ['all', 'txs', 'utxos', 'addresses'].map((sc) =>
          ss.dashboardChip({ clickable: true, active: r15State.searchScope === sc, data: { 'search-scope': sc } }, sc.toUpperCase())
        )),
      ss.dashboardCard({ go: 'tx' },
        ss.hstack({ justifyBetween: true },
          ss.hstack({ gap: 'xs' }, ss.txTypeIcon({ type: 'receive' }), ss.text({ weight: 'medium' }, '+250,000 sats')),
          ss.text({ size: 'xs', color: 'muted' }, '2d ago')),
        ss.text({ size: 'xs', color: 'muted' }, 'Label: Cold storage DCA')),
      ss.dashboardCard({ go: 'account-utxo' },
        ss.hstack({ justifyBetween: true },
          ss.text({ weight: 'medium' }, 'UTXO · 1,420,000 sats'),
          ss.text({ size: 'xs', color: 'muted' }, 'bc1q…0wlh')),
        ss.text({ size: 'xs', color: 'muted' }, 'Tag: Savings'))),
  bind: (body) => {
    body.querySelectorAll('[data-search-scope]').forEach((el) => {
      el.onclick = () => {
        r15State.searchScope = el.dataset.searchScope
        openKitScreen('account-search')
      }
    })
  }
})

registerScreen('account-nostr-message', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/[id]/settings/nostr/message/[messageId].tsx',
  title: () => 'Sync message',
  back: 'account-nostr-group-chat',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.detailsList({ columns: 1, items: [['Kind', '1059 · NIP-17 Gift Wrap'], ['Author', 'npub1dhfm…3d8yn'], ['Relay', 'wss://relay.damus.io'], ['Timestamp', 'Dec 10, 2026 · 14:12 UTC']] }),
      ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Payload'),
      `<pre style="margin:0;padding:12px;border-radius:3px;background:var(--gray-900);color:var(--gray-100);font-size:11px;overflow:auto">{"type":"label","ref":"bc1q…0wlh","label":"Cold storage"}</pre>`)
})

registerScreen('account-tx-fee-replacement', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/[id]/transaction/[txid]/feeReplacement.tsx',
  title: () => 'Bump fee (RBF)',
  back: 'tx',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.detailsList({ columns: 2, items: [['Original rate', '4.2', { unit: 'sat/vB' }], ['Minimum bump', '5.2', { unit: 'sat/vB' }]] }),
      ss.feeInput({ value: 12.5, min: 5.2, max: 80, vbytes: 141 }),
      ss.button({ label: 'Preview replacement', variant: 'secondary', go: 'preview' }),
      ss.button({ label: t('common.cancel'), variant: 'ghost', go: 'tx' }))
})

registerScreen('add-import-wif', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/bitcoin/account/add/(common)/import/wif/[keyIndex].tsx',
  title: () => 'Import WIF',
  back: 'new-singlesig',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.text({ color: 'muted' }, 'Import a single Wallet Import Format (WIF) private key.'),
      ss.textInput({ multiline: true, mono: true, placeholder: 'L1aW4aubDFB7yfras2S1mN3bqg9nwySY8nkoLmJebSLD5BWv3ENZ' }),
      ss.button({ label: 'Import key', variant: 'secondary', go: 'add-created' }),
      ss.button({ label: t('common.cancel'), variant: 'ghost', go: 'new-singlesig' }))
})

// --- Nostr new routes (calendar/calendars, edit, event, chat/message, pow) --------

registerScreen('nostr-calendar-calendars', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/account/[npub]/calendar/calendars.tsx',
  title: () => 'Calendars',
  back: 'nostr-calendar',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ...r15State.calendars.map((cal) =>
        ss.dashboardCard({},
          ss.hstack({ justifyBetween: true },
            ss.vstack({ gap: 'xxs' }, ss.text({ weight: 'medium' }, cal.name), ss.text({ size: 'xs', color: 'muted' }, `${cal.count} events`)),
            ss.checkbox({ selected: cal.subscribed, data: { 'cal-toggle': cal.id } })))
      ),
      ss.button({ label: 'New calendar', variant: 'outline', id: 'r15-new-cal' })),
  bind: (body) => {
    body.querySelectorAll('[data-cal-toggle]').forEach((el) => {
      el.onclick = () => {
        const cal = r15State.calendars.find((c) => c.id === el.dataset.calToggle)
        if (cal) cal.subscribed = !cal.subscribed
        openKitScreen('nostr-calendar-calendars')
      }
    })
    body.querySelector('#r15-new-cal').onclick = () => ss.toast('Calendar created (fixture)')
  }
})

registerScreen('nostr-calendar-event', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/account/[npub]/calendar/event.tsx',
  title: () => 'Event',
  back: 'nostr-calendar',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.dashboardCard({ tone: 'accent' },
        ss.dashboardHeader({ icon: ss.icon('calendar', { size: 14 }), label: 'NIP-52 · Time-based' }),
        ss.text({ size: 'xl', weight: 'light' }, 'Bitcoin Dev Call #48'),
        ss.dashboardMeta({}, 'Thu, Dec 10, 2026 · 18:00 – 19:00 UTC')),
      ss.text({ color: 'muted' }, 'Weekly review of BDK, Payjoin v2, and Nostr NIP-17 signing flows.'),
      ss.detailsList({ columns: 1, items: [['Location', 'nostr:meet · #satsigner'], ['Host', 'npub1dhfm…3d8yn']] }),
      ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'RSVP'),
      ss.hstack({ gap: 'xs' },
        ['accepted', 'tentative', 'declined'].map((st) =>
          ss.button({ label: st, variant: r15State.rsvpStatus === st ? 'secondary' : 'outline', data: { 'rsvp-st': st }, style: 'flex:1;height:40px' })
        )),
      ss.button({ label: 'Edit event', variant: 'outline', go: 'nostr-calendar-edit' })),
  bind: (body) => {
    body.querySelectorAll('[data-rsvp-st]').forEach((el) => {
      el.onclick = () => {
        r15State.rsvpStatus = el.dataset.rsvpSt
        openKitScreen('nostr-calendar-event')
      }
    })
  }
})

registerScreen('nostr-calendar-edit', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/account/[npub]/calendar/edit.tsx',
  title: () => 'Edit event',
  back: 'nostr-calendar-event',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.textInput({ value: 'Bitcoin Dev Call #48', placeholder: 'Title' }),
      ss.hstack({ gap: 'sm' },
        ss.textInput({ value: '2026-12-10', placeholder: 'Date' }),
        ss.textInput({ value: '18:00', placeholder: 'Time' })),
      ss.textInput({ value: 'nostr:meet · #satsigner', placeholder: 'Location' }),
      ss.textInput({ multiline: true, value: 'Weekly review of BDK, Payjoin v2, and Nostr NIP-17 signing flows.', placeholder: 'Description' }),
      ss.button({ label: t('common.save'), variant: 'secondary', id: 'r15-cal-save' }),
      ss.button({ label: t('common.cancel'), variant: 'ghost', go: 'nostr-calendar-event' })),
  bind: (body) => {
    body.querySelector('#r15-cal-save').onclick = () => {
      ss.toast('Event published (fixture)')
      go('nostr-calendar-event')
    }
  }
})

registerScreen('nostr-chat-message', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/account/[npub]/chat/message/[messageId].tsx',
  title: () => 'Message details',
  back: 'nostr-chat-peer',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.detailsList({ columns: 1, items: [['Protocol', 'NIP-17 · Kind 14 rumor'], ['Session', 'dev-audit · #04'], ['Reply cost', '18 sats'], ['Event ID', '9f4a…c21e']] }),
      ss.text({ size: 'xs', color: 'muted', uppercase: true }, 'Raw event JSON'),
      `<pre style="margin:0;padding:12px;border-radius:3px;background:var(--gray-900);color:var(--gray-100);font-size:11px;overflow:auto">{"kind":14,"tags":[["p","…"],["subject","dev-audit"]],"content":"Signed PSBT attached."}</pre>`)
})

registerScreen('nostr-pow', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/signer/nostr/account/[npub]/pow.tsx',
  title: () => 'Proof of Work (NIP-13)',
  back: 'nostr-settings',
  render: () =>
    ss.vstack({ gap: 'md', style: 'padding-bottom:32px' },
      ss.text({ color: 'muted' }, 'Mine leading zero bits on published Nostr events to pass spam-filtering relays.'),
      ...[0, 8, 16, 20].map((bits) =>
        ss.radio({ variant: 'outline', label: bits === 0 ? 'Off (0 bits)' : `${bits} bits`, group: 'nostr-pow', selected: r15State.powDifficulty === bits, data: { 'pow-bits': bits } })
      )),
  bind: (body) => {
    body.querySelectorAll('[data-pow-bits]').forEach((el) => {
      el.onclick = () => {
        r15State.powDifficulty = Number(el.dataset.powBits)
        openKitScreen('nostr-pow')
      }
    })
  }
})
