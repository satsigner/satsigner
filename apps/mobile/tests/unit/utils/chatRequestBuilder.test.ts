import {
  DESIGN_CHAT_PSBT_CARDS,
  DESIGN_NOSTR_ME_HEX,
  DESIGN_NOSTR_ME_NPUB
} from '@/constants/designNostrSamples'
import { NOSTR_CHAT_DEFAULT_SESSION_ID } from '@/constants/nostr'
import { findChatPaymentRequests } from '@/utils/chatPaymentRequests'
import {
  buildArkPaymentMessage,
  buildBitcoinPaymentUri,
  buildChatAgentTopupCommand,
  buildNostrSignRequestMessage,
  CHAT_AGENT_ACTIONS,
  CHAT_AGENT_TOPUP_PRESETS_SATS,
  collectActiveDraftPsbts,
  convertChatRequestSatsToFiatInput,
  parseChatRequestAmountSats,
  parseChatRequestFiatInput,
  parseChatRequestSatsInput,
  validateChatPsbt
} from '@/utils/chatRequestBuilder'
import { parseSignRequests } from '@/utils/signingQueue'

const SAMPLE_ADDRESS = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'
const SAMPLE_ARK_ADDRESS =
  'ark1qq4hfssprtcgnjzf8qlw2f78yvjau5kldfugg29k34y7j96q2w4t'
const PEER_HEX = 'a'.repeat(64)

describe('buildBitcoinPaymentUri', () => {
  it('builds a bare bitcoin: URI when amount and label are omitted', () => {
    const uri = buildBitcoinPaymentUri({ address: SAMPLE_ADDRESS })
    expect(uri).toBe(`bitcoin:${SAMPLE_ADDRESS}`)
    const [parsed] = findChatPaymentRequests(uri)
    expect(parsed).toMatchObject({
      address: SAMPLE_ADDRESS,
      amountSats: 0,
      kind: 'bitcoin'
    })
  })

  it('encodes amount in BTC and label for chat payment cards', () => {
    const uri = buildBitcoinPaymentUri({
      address: SAMPLE_ADDRESS,
      amountSats: 210_000,
      label: 'Coffee & lunch'
    })
    expect(uri).toBe(
      `bitcoin:${SAMPLE_ADDRESS}?amount=0.0021&label=Coffee%20%26%20lunch`
    )
    const [parsed] = findChatPaymentRequests(uri)
    expect(parsed).toMatchObject({
      address: SAMPLE_ADDRESS,
      amountSats: 210_000,
      kind: 'bitcoin',
      label: 'Coffee & lunch'
    })
  })
})

describe('buildArkPaymentMessage', () => {
  it('returns the trimmed address alone without a label', () => {
    expect(buildArkPaymentMessage({ address: ` ${SAMPLE_ARK_ADDRESS} ` })).toBe(
      SAMPLE_ARK_ADDRESS
    )
  })

  it('prepends the label on its own line when given', () => {
    expect(
      buildArkPaymentMessage({
        address: SAMPLE_ARK_ADDRESS,
        label: 'Ark split'
      })
    ).toBe(`Ark split\n${SAMPLE_ARK_ADDRESS}`)
  })
})

describe('buildNostrSignRequestMessage', () => {
  it('produces a fenced nostr-sign-request block that parseSignRequests accepts', () => {
    const nowSeconds = 1_750_000_000
    const text = buildNostrSignRequestMessage({
      content: 'gm from satsigner',
      label: 'Publish gm note',
      nowSeconds,
      peerPubkey: DESIGN_NOSTR_ME_HEX,
      requestId: 'req-42'
    })

    const requests = parseSignRequests(text, [], {
      identityNpub: DESIGN_NOSTR_ME_NPUB,
      messageId: 'm'.repeat(64),
      ownPubkey: DESIGN_NOSTR_ME_HEX,
      peerPubkey: PEER_HEX,
      receivedAt: nowSeconds,
      requestedAt: nowSeconds,
      sessionId: NOSTR_CHAT_DEFAULT_SESSION_ID
    })

    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      label: 'Publish gm note',
      method: 'sign_event',
      requestId: 'req-42',
      status: 'pending'
    })
  })
})

describe('validateChatPsbt and collectActiveDraftPsbts', () => {
  const multisigPsbt = DESIGN_CHAT_PSBT_CARDS[2].message.description
  const singleSigPsbt = DESIGN_CHAT_PSBT_CARDS[0].message.description

  it('validates base64 and hex PSBTs and rejects garbage', () => {
    const fromBase64 = validateChatPsbt(multisigPsbt)
    expect(fromBase64?.details.keyCount).toBe(3)
    expect(fromBase64?.details.keysRequired).toBe(2)

    const hexPsbt = Buffer.from(singleSigPsbt, 'base64').toString('hex')
    const fromHex = validateChatPsbt(hexPsbt)
    expect(fromHex?.psbtBase64).toBe(singleSigPsbt)

    expect(validateChatPsbt('not a psbt')).toBeNull()
    expect(validateChatPsbt('   ')).toBeNull()
  })

  it('collects active builder and saved draft PSBTs without duplicating accounts', () => {
    const drafts = collectActiveDraftPsbts({
      accounts: [
        { id: 'acc-1', name: 'Spending' },
        { id: 'acc-2', name: 'Vault 2-of-3' }
      ],
      activeAccountId: 'acc-1',
      activePsbtBase64: singleSigPsbt,
      drafts: {
        'acc-1': { signedPsbtBase64: multisigPsbt },
        'acc-2': { signedPsbtBase64: multisigPsbt },
        'acc-missing': { signedPsbtBase64: singleSigPsbt }
      }
    })

    expect(drafts).toHaveLength(2)
    expect(drafts[0]).toMatchObject({
      accountId: 'acc-1',
      accountName: 'Spending',
      isMultisig: false
    })
    expect(drafts[1]).toMatchObject({
      accountId: 'acc-2',
      accountName: 'Vault 2-of-3',
      collectedCount: 1,
      isMultisig: true,
      keyCount: 3,
      keysRequired: 2
    })
  })
})

describe('chat request amount and historical rate conversion', () => {
  it('parses sats and fiat inputs safely', () => {
    expect(parseChatRequestSatsInput('21,000')).toBe(21_000)
    expect(parseChatRequestSatsInput('')).toBe(0)
    expect(parseChatRequestSatsInput('0')).toBe(0)

    expect(parseChatRequestFiatInput('12.50')).toBe(12.5)
    expect(parseChatRequestFiatInput('12,50')).toBe(12.5)
    expect(parseChatRequestFiatInput('0')).toBeNull()
    expect(parseChatRequestFiatInput('abc')).toBeNull()
  })

  it('recomputes sats when switching to a historical exchange rate', () => {
    const atCurrentRate = parseChatRequestAmountSats({
      fiatInput: '100',
      mode: 'fiat',
      price: 100_000,
      satsInput: ''
    })
    const atOldRate = parseChatRequestAmountSats({
      fiatInput: '100',
      mode: 'fiat',
      price: 20_000,
      satsInput: ''
    })

    expect(atCurrentRate).toBe(100_000)
    expect(atOldRate).toBe(500_000)
    expect(
      parseChatRequestAmountSats({
        fiatInput: '100',
        mode: 'fiat',
        price: 0,
        satsInput: ''
      })
    ).toBe(0)
    expect(
      parseChatRequestAmountSats({
        fiatInput: '100',
        mode: 'sats',
        price: 20_000,
        satsInput: '42000'
      })
    ).toBe(42_000)
  })

  it('converts sats to a 2-decimal fiat string at the active rate', () => {
    expect(convertChatRequestSatsToFiatInput(500_000, 20_000)).toBe('100.00')
    expect(convertChatRequestSatsToFiatInput(0, 20_000)).toBe('')
    expect(convertChatRequestSatsToFiatInput(500_000, 0)).toBe('')
  })
})

describe('chat agent actions', () => {
  it('exposes the pi bridge commands with unique ids', () => {
    const ids = CHAT_AGENT_ACTIONS.map((action) => action.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(CHAT_AGENT_ACTIONS.map((action) => action.command)).toStrictEqual([
      '!pi new',
      '!pi stop',
      '!pi status',
      '!pi sessions',
      '!pi usage',
      '!pi verbose on',
      '!pi verbose off',
      '!pi restart',
      '!pi delete'
    ])
  })

  it('builds top-up commands for preset and custom amounts', () => {
    expect(CHAT_AGENT_TOPUP_PRESETS_SATS).toStrictEqual([
      2000, 5000, 10_000, 21_000
    ])
    expect(buildChatAgentTopupCommand()).toBe('!pi topup')
    expect(buildChatAgentTopupCommand(0)).toBe('!pi topup')
    expect(buildChatAgentTopupCommand(-500)).toBe('!pi topup')
    expect(buildChatAgentTopupCommand(21_000)).toBe('!pi topup 21000')
  })
})
