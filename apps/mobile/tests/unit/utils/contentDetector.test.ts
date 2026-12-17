import { getEncodedTokenV4 } from '@cashu/cashu-ts'

import {
  detectContentByContext,
  extractCashuTokenFromString,
  getContentTypeDescription,
  isContentTypeSupportedInContext,
  prepareEcashTokenInput
} from '@/utils/contentDetector'

import {
  addresses,
  bip321Uris,
  bolt12Offers,
  cashuTokens,
  lightningInvoices,
  lnurls
} from './bip321Samples'

describe('contentDetector', () => {
  describe('detectContentByContext - Bitcoin context', () => {
    describe('bitcoin addresses', () => {
      it('should detect mainnet P2WPKH address', async () => {
        const result = await detectContentByContext(
          addresses.mainnet.p2wpkh,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_address')
        expect(result.isValid).toBe(true)
      })

      it('should detect mainnet P2PKH address', async () => {
        const result = await detectContentByContext(
          addresses.mainnet.p2pkh,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_address')
        expect(result.isValid).toBe(true)
      })

      it('should detect mainnet P2SH address', async () => {
        const result = await detectContentByContext(
          addresses.mainnet.p2sh,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_address')
        expect(result.isValid).toBe(true)
      })

      it('should detect testnet P2WPKH address', async () => {
        const result = await detectContentByContext(
          addresses.testnet.p2wpkh,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_address')
        expect(result.isValid).toBe(true)
      })

      it('should detect regtest address', async () => {
        const result = await detectContentByContext(
          addresses.regtest.p2wpkh,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_address')
        expect(result.isValid).toBe(true)
      })

      it('should detect testnet P2PKH and P2SH addresses', async () => {
        for (const address of [
          addresses.testnet.p2pkh,
          addresses.testnet.p2sh
        ]) {
          const result = await detectContentByContext(address, 'bitcoin')
          expect(result.type).toBe('bitcoin_address')
          expect(result.isValid).toBe(true)
        }
      })

      it('should not detect an address with a wrong checksum', async () => {
        const result = await detectContentByContext(
          addresses.invalid.wrongChecksum,
          'bitcoin'
        )
        expect(result.type).not.toBe('bitcoin_address')
      })
    })

    describe('bip-321 URIs', () => {
      it('should detect basic BIP-321 URI', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.addressOnly,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })

      it('should detect BIP-321 URI with amount', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.withAmount,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })

      it('should detect BIP-321 URI with label', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.withLabel,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })

      it('should detect uppercase scheme BIP-321 URI', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.uppercaseScheme,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })

      it('should detect testnet BIP-321 URI', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.testnet,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })

      it('should detect regtest BIP-321 URI', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.regtest,
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })

      it('should detect payjoin BIP21 URI as bitcoin_uri', async () => {
        const result = await detectContentByContext(
          'bitcoin:tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx?amount=0.0001&pjos=0&pj=https://payjo.in/mb#RK1-x',
          'bitcoin'
        )
        expect(result.type).toBe('bitcoin_uri')
        expect(result.isValid).toBe(true)
      })
    })

    describe('incompatible content in Bitcoin context', () => {
      it('should mark Lightning invoice as incompatible', async () => {
        const result = await detectContentByContext(
          lightningInvoices.mainnet.basic,
          'bitcoin'
        )
        expect(result.type).toBe('incompatible')
      })

      it('should mark ecash token as incompatible', async () => {
        const result = await detectContentByContext(
          cashuTokens.valid.v3,
          'bitcoin'
        )
        expect(result.type).toBe('incompatible')
      })
    })
  })

  describe('detectContentByContext - Lightning context', () => {
    describe('bolt11 invoices by network', () => {
      it('should detect mainnet invoice (lnbc)', async () => {
        const result = await detectContentByContext(
          lightningInvoices.mainnet.basic,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should detect testnet invoice (lntb)', async () => {
        const result = await detectContentByContext(
          lightningInvoices.testnet.basic,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should detect regtest invoice (lnbcrt)', async () => {
        const result = await detectContentByContext(
          lightningInvoices.regtest.basic,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should detect signet invoice (lntbs)', async () => {
        const result = await detectContentByContext(
          lightningInvoices.signet.basic,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should include network in metadata for mainnet', async () => {
        const result = await detectContentByContext(
          lightningInvoices.mainnet.basic,
          'lightning'
        )
        expect(result.metadata?.network).toBe('bitcoin')
      })

      it('should include network in metadata for testnet', async () => {
        const result = await detectContentByContext(
          lightningInvoices.testnet.basic,
          'lightning'
        )
        expect(result.metadata?.network).toBe('testnet')
      })

      it('should include network in metadata for signet', async () => {
        const result = await detectContentByContext(
          lightningInvoices.signet.basic,
          'lightning'
        )
        expect(result.metadata?.network).toBe('signet')
      })
    })

    describe('bolt12 offers', () => {
      it('should detect BOLT12 offer (lno)', async () => {
        const result = await detectContentByContext(
          bolt12Offers.valid.basic,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.metadata?.isBolt12).toBe(true)
        expect(result.isValid).toBe(true)
      })

      it('should reject invalid BOLT12 offer', async () => {
        const result = await detectContentByContext(
          bolt12Offers.invalid.tooShort,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.metadata?.isBolt12).toBe(true)
        expect(result.isValid).toBe(false)
      })
    })

    describe('lnurl', () => {
      it('should detect LNURL pay', async () => {
        const result = await detectContentByContext(
          lnurls.valid.pay,
          'lightning'
        )
        expect(result.type).toBe('lnurl')
        expect(result.isValid).toBe(true)
      })

      it('should detect LNURL withdraw', async () => {
        const result = await detectContentByContext(
          lnurls.valid.withdraw,
          'lightning'
        )
        expect(result.type).toBe('lnurl')
        expect(result.isValid).toBe(true)
      })
    })

    describe('lightning: URI prefix handling', () => {
      it('should detect BOLT11 with lightning: prefix', async () => {
        const result = await detectContentByContext(
          `lightning:${lightningInvoices.mainnet.basic}`,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should detect BOLT11 with LIGHTNING: uppercase prefix', async () => {
        const result = await detectContentByContext(
          `LIGHTNING:${lightningInvoices.mainnet.basic}`,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should detect BOLT12 with lightning: prefix', async () => {
        const result = await detectContentByContext(
          `lightning:${bolt12Offers.valid.basic}`,
          'lightning'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.metadata?.isBolt12).toBe(true)
      })

      it('should detect LNURL with lightning: prefix', async () => {
        const result = await detectContentByContext(
          `lightning:${lnurls.valid.pay}`,
          'lightning'
        )
        expect(result.type).toBe('lnurl')
        expect(result.isValid).toBe(true)
      })
    })

    describe('lightning node URI', () => {
      const nodePubkey = `02${'ab'.repeat(32)}`
      const nodeUri = `${nodePubkey}@199.84.252.119:9735`

      it('should detect pubkey@host:port from a node QR', async () => {
        const result = await detectContentByContext(nodeUri, 'lightning')
        expect(result.type).toBe('lightning_node')
        expect(result.isValid).toBe(true)
        expect(result.cleaned).toBe(nodeUri)
      })

      it('should detect lightning: prefixed node URI', async () => {
        const result = await detectContentByContext(
          `lightning:${nodeUri}`,
          'lightning'
        )
        expect(result.type).toBe('lightning_node')
        expect(result.isValid).toBe(true)
        expect(result.cleaned).toBe(nodeUri)
      })
    })

    describe('lND REST API config connection string', () => {
      it('should detect config= URL ending in .config', async () => {
        const payload =
          'config=https://node.example/lnd-config/67396729165820868379/lnd.config'
        const result = await detectContentByContext(payload, 'lightning')
        expect(result.type).toBe('lnd_rest_config')
        expect(result.isValid).toBe(true)
        expect(result.cleaned).toBe(payload)
      })

      it('should accept CONFIG= prefix case-insensitively', async () => {
        const payload =
          'CONFIG=https://node.example/lnd-config/67396729165820868379/lnd.config'
        const result = await detectContentByContext(payload, 'lightning')
        expect(result.type).toBe('lnd_rest_config')
        expect(result.isValid).toBe(true)
      })

      it('should detect bare https config file URL', async () => {
        const payload = 'https://node.example/lnd-config/1/lnd.config'
        const result = await detectContentByContext(payload, 'lightning')
        expect(result.type).toBe('lnd_rest_config')
        expect(result.isValid).toBe(true)
      })

      it('should detect lndconnect URI with onion host', async () => {
        const macB64 = Buffer.from('cafebabe', 'hex').toString('base64')
        const payload =
          'lndconnect://abcdefghijklmnopqrstuvwxyz012345abcdefghijklmnop.onion:8080' +
          `?cert=LS0tLS1CRUdJTi&macaroon=${macB64}`
        const result = await detectContentByContext(payload, 'lightning')
        expect(result.type).toBe('lnd_rest_config')
        expect(result.isValid).toBe(true)
        expect(result.cleaned).toBe(payload)
      })
    })

    describe('incompatible content in Lightning context', () => {
      it('should mark Bitcoin address as incompatible', async () => {
        const result = await detectContentByContext(
          addresses.mainnet.p2wpkh,
          'lightning'
        )
        expect(result.type).toBe('incompatible')
      })

      it('should mark BIP-321 URI as incompatible', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.withAmount,
          'lightning'
        )
        expect(result.type).toBe('incompatible')
      })
    })
  })

  describe('detectContentByContext - Ecash context', () => {
    describe('cashu tokens', () => {
      it('should detect v3 Cashu token', async () => {
        const result = await detectContentByContext(
          cashuTokens.valid.v3,
          'ecash'
        )
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
        expect(result.metadata?.version).toBe('v3')
      })

      it('should detect v4 Cashu token', async () => {
        const result = await detectContentByContext(
          cashuTokens.valid.v4,
          'ecash'
        )
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
        expect(result.metadata?.version).toBe('v4')
      })

      it('should read the mint of a token with short v2 keyset ids', async () => {
        const token = getEncodedTokenV4({
          mint: 'https://mint.example',
          proofs: [
            {
              C: '02c020067db727d586bc3183aecf97fcb800c3f4cc4759f69c626c9db5d8f5b5d4',
              amount: 8,
              id: `01${'ab'.repeat(32)}`,
              secret: 's-1'
            }
          ],
          unit: 'sat'
        })
        const result = await detectContentByContext(token, 'ecash')
        expect(result.isValid).toBe(true)
        expect(result.metadata).toStrictEqual({
          mint: 'https://mint.example',
          proofs: 1,
          version: 'v4'
        })
      })

      it('should reject a v4 token that does not decode', async () => {
        const result = await detectContentByContext(
          'cashuBnot-a-token',
          'ecash'
        )
        expect(result.isValid).toBe(false)
      })
    })

    describe('lightning in ecash context', () => {
      it('should allow Lightning invoice in ecash context', async () => {
        const result = await detectContentByContext(
          lightningInvoices.mainnet.basic,
          'ecash'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })

      it('should allow LNURL in ecash context', async () => {
        const result = await detectContentByContext(lnurls.valid.pay, 'ecash')
        expect(result.type).toBe('lnurl')
        expect(result.isValid).toBe(true)
      })
    })

    describe('cashu: URI prefix handling', () => {
      it('should detect v3 token with cashu: prefix', async () => {
        const result = await detectContentByContext(
          `cashu:${cashuTokens.valid.v3}`,
          'ecash'
        )
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
        expect(result.metadata?.version).toBe('v3')
      })

      it('should detect v4 token with cashu: prefix', async () => {
        const result = await detectContentByContext(
          `cashu:${cashuTokens.valid.v4}`,
          'ecash'
        )
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
        expect(result.metadata?.version).toBe('v4')
      })

      it('should detect token with web+cashu: prefix', async () => {
        const result = await detectContentByContext(
          `web+cashu:${cashuTokens.valid.v3}`,
          'ecash'
        )
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
      })

      it('should detect v3 token embedded in a wallet URL path', async () => {
        const wrapped = `https://wallet.example/e/${cashuTokens.valid.v3}`
        const result = await detectContentByContext(wrapped, 'ecash')
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
        expect(result.cleaned).toBe(cashuTokens.valid.v3)
        expect(result.raw).toBe(wrapped)
      })

      it('should detect v4 token embedded in a wallet URL path', async () => {
        const wrapped = `https://some-wallet.app/e/${cashuTokens.valid.v4}`
        const result = await detectContentByContext(wrapped, 'ecash')
        expect(result.type).toBe('ecash_token')
        expect(result.isValid).toBe(true)
        expect(result.cleaned).toBe(cashuTokens.valid.v4)
      })

      it('should extract token via extractCashuTokenFromString', () => {
        const wrapped = `https://wallet.example/e/${cashuTokens.valid.v3}`
        expect(extractCashuTokenFromString(wrapped)).toBe(cashuTokens.valid.v3)
      })

      it('prepareEcashTokenInput should match extract for URL-wrapped tokens', () => {
        const wrapped = `https://x.test/e/${cashuTokens.valid.v4}`
        expect(prepareEcashTokenInput(wrapped)).toBe(cashuTokens.valid.v4)
      })

      it('should detect lightning invoice with lightning: prefix in ecash context', async () => {
        const result = await detectContentByContext(
          `lightning:${lightningInvoices.mainnet.basic}`,
          'ecash'
        )
        expect(result.type).toBe('lightning_invoice')
        expect(result.isValid).toBe(true)
      })
    })

    describe('incompatible content in Ecash context', () => {
      it('should mark Bitcoin address as incompatible', async () => {
        const result = await detectContentByContext(
          addresses.mainnet.p2wpkh,
          'ecash'
        )
        expect(result.type).toBe('incompatible')
      })

      it('should mark BIP-321 URI as incompatible', async () => {
        const result = await detectContentByContext(
          bip321Uris.valid.withAmount,
          'ecash'
        )
        expect(result.type).toBe('incompatible')
      })
    })
  })

  describe('detectContentByContext - developer_recover context', () => {
    it('should detect encrypted backup JSON', async () => {
      const payload = JSON.stringify({
        cipher: 'abc',
        iv: 'def',
        salt: 'ghi',
        v: 1
      })
      const result = await detectContentByContext(payload, 'developer_recover')
      expect(result.type).toBe('encrypted_backup')
      expect(result.isValid).toBe(true)
      expect(result.cleaned).toBe(payload)
    })

    it('should return unknown for invalid JSON in developer_recover', async () => {
      const result = await detectContentByContext(
        '{"cipher":"only"}',
        'developer_recover'
      )
      expect(result.type).toBe('unknown')
      expect(result.isValid).toBe(false)
    })

    it('should not fall back to detectImportContent for developer_recover', async () => {
      const result = await detectContentByContext(
        'ur:crypto-psbt/oeadcsdz',
        'developer_recover'
      )
      expect(result.type).toBe('unknown')
      expect(result.isValid).toBe(false)
    })
  })

  describe('detectContentByContext - edge cases', () => {
    it('should return unknown for empty string', async () => {
      const result = await detectContentByContext('', 'bitcoin')
      expect(result.type).toBe('unknown')
      expect(result.isValid).toBe(false)
    })

    it('should return unknown for whitespace only', async () => {
      const result = await detectContentByContext('   ', 'bitcoin')
      expect(result.type).toBe('unknown')
      expect(result.isValid).toBe(false)
    })

    it('should return unknown for random text', async () => {
      const result = await detectContentByContext(
        'random text that is not valid',
        'bitcoin'
      )
      expect(result.type).toBe('unknown')
      expect(result.isValid).toBe(false)
    })
  })

  describe('isContentTypeSupportedInContext', () => {
    describe('bitcoin context', () => {
      it('should support bitcoin_address', () => {
        expect(
          isContentTypeSupportedInContext('bitcoin_address', 'bitcoin')
        ).toBe(true)
      })

      it('should support bitcoin_uri', () => {
        expect(isContentTypeSupportedInContext('bitcoin_uri', 'bitcoin')).toBe(
          true
        )
      })

      it('should support psbt', () => {
        expect(isContentTypeSupportedInContext('psbt', 'bitcoin')).toBe(true)
      })

      it('should not support lightning_invoice', () => {
        expect(
          isContentTypeSupportedInContext('lightning_invoice', 'bitcoin')
        ).toBe(false)
      })

      it('should not support ecash_token', () => {
        expect(isContentTypeSupportedInContext('ecash_token', 'bitcoin')).toBe(
          false
        )
      })
    })

    describe('lightning context', () => {
      it('should support lightning_invoice', () => {
        expect(
          isContentTypeSupportedInContext('lightning_invoice', 'lightning')
        ).toBe(true)
      })

      it('should support lnurl', () => {
        expect(isContentTypeSupportedInContext('lnurl', 'lightning')).toBe(true)
      })

      it('should support lnd_rest_config', () => {
        expect(
          isContentTypeSupportedInContext('lnd_rest_config', 'lightning')
        ).toBe(true)
      })

      it('should support lightning_node', () => {
        expect(
          isContentTypeSupportedInContext('lightning_node', 'lightning')
        ).toBe(true)
      })

      it('should not support bitcoin_address', () => {
        expect(
          isContentTypeSupportedInContext('bitcoin_address', 'lightning')
        ).toBe(false)
      })
    })

    describe('ecash context', () => {
      it('should support ecash_token', () => {
        expect(isContentTypeSupportedInContext('ecash_token', 'ecash')).toBe(
          true
        )
      })

      it('should support lightning_invoice', () => {
        expect(
          isContentTypeSupportedInContext('lightning_invoice', 'ecash')
        ).toBe(true)
      })

      it('should support lnurl', () => {
        expect(isContentTypeSupportedInContext('lnurl', 'ecash')).toBe(true)
      })

      it('should not support bitcoin_address', () => {
        expect(
          isContentTypeSupportedInContext('bitcoin_address', 'ecash')
        ).toBe(false)
      })
    })

    describe('developer_recover context', () => {
      it('should support encrypted_backup', () => {
        expect(
          isContentTypeSupportedInContext(
            'encrypted_backup',
            'developer_recover'
          )
        ).toBe(true)
      })

      it('should not support lightning_invoice', () => {
        expect(
          isContentTypeSupportedInContext(
            'lightning_invoice',
            'developer_recover'
          )
        ).toBe(false)
      })
    })
  })

  describe('getContentTypeDescription', () => {
    it('should return correct description for bitcoin_address', () => {
      expect(getContentTypeDescription('bitcoin_address')).toBe(
        'Bitcoin Address'
      )
    })

    it('should return correct description for bitcoin_uri', () => {
      expect(getContentTypeDescription('bitcoin_uri')).toBe(
        'Bitcoin Payment Request'
      )
    })

    it('should return correct description for lightning_invoice', () => {
      expect(getContentTypeDescription('lightning_invoice')).toBe(
        'Lightning Network Invoice'
      )
    })

    it('should return correct description for ecash_token', () => {
      expect(getContentTypeDescription('ecash_token')).toBe('Ecash Token')
    })

    it('should return correct description for encrypted_backup', () => {
      expect(getContentTypeDescription('encrypted_backup')).toBe(
        'Encrypted Backup'
      )
    })

    it('should return correct description for lnurl', () => {
      expect(getContentTypeDescription('lnurl')).toBe('LNURL Payment Request')
    })

    it('should return correct description for lnd_rest_config', () => {
      expect(getContentTypeDescription('lnd_rest_config')).toBe(
        'LND REST API Config'
      )
    })

    it('should describe lightning_node', () => {
      expect(getContentTypeDescription('lightning_node')).toBe(
        'Lightning Node URI'
      )
    })

    it('should return correct description for unknown', () => {
      expect(getContentTypeDescription('unknown')).toBe('Unknown Content')
    })

    it('should describe bitcoin_wif and bitcoin_bip38', () => {
      expect(getContentTypeDescription('bitcoin_wif')).toBe(
        'Bitcoin Private Key (WIF)'
      )
      expect(getContentTypeDescription('bitcoin_bip38')).toBe(
        'Encrypted Bitcoin Private Key (BIP38)'
      )
    })
  })

  describe('wIF and BIP38 detection', () => {
    it('detects compressed and uncompressed mainnet WIFs in bitcoin context', () => {
      const compressed = detectContentByContext(
        'KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617',
        'bitcoin'
      )
      expect(compressed.type).toBe('bitcoin_wif')
      expect(compressed.isValid).toBe(true)
      expect(compressed.metadata).toStrictEqual({
        compressed: true,
        isMainnet: true
      })

      const uncompressed = detectContentByContext(
        '5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ',
        'bitcoin'
      )
      expect(uncompressed.type).toBe('bitcoin_wif')
      expect(uncompressed.isValid).toBe(true)
      expect(uncompressed.metadata).toStrictEqual({
        compressed: false,
        isMainnet: true
      })
    })

    it('detects testnet/signet WIFs in bitcoin context', () => {
      const result = detectContentByContext(
        'cNfTcM9zUuCLjePzfHFokPzhvnbdwbsUgfGRS9QS1Yf7pUCgcyRD',
        'bitcoin'
      )
      expect(result.type).toBe('bitcoin_wif')
      expect(result.isValid).toBe(true)
      expect(result.metadata).toStrictEqual({
        compressed: true,
        isMainnet: false
      })
    })

    it('detects BIP38 encrypted private keys in bitcoin context', () => {
      const result = detectContentByContext(
        '6PRVWUbkzzsbcVac2qwfssoUJAN1Xhrg6bNk8J7Nzm5H7kxEbn2Nh2ZoGg',
        'bitcoin'
      )
      expect(result.type).toBe('bitcoin_bip38')
      expect(result.isValid).toBe(true)
    })

    it('marks bitcoin_wif and bitcoin_bip38 supported in bitcoin context', () => {
      expect(isContentTypeSupportedInContext('bitcoin_wif', 'bitcoin')).toBe(
        true
      )
      expect(isContentTypeSupportedInContext('bitcoin_bip38', 'bitcoin')).toBe(
        true
      )
    })
  })
})
