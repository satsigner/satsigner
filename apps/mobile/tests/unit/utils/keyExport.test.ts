import { shareFile } from '@/utils/filesystem'
import { shareDescriptorFile, sharePublicKeyFile } from '@/utils/keyExport'

jest.mock<Partial<typeof import('@/utils/filesystem')>>(
  '@/utils/filesystem',
  () => ({ shareFile: jest.fn() })
)

const mockShareFile = jest.mocked(shareFile)

describe('key export files', () => {
  beforeEach(() => {
    mockShareFile.mockClear()
    jest.useFakeTimers({ now: new Date('2026-01-02T03:04:05.678Z') })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('names a descriptor file after the account and the key', async () => {
    await shareDescriptorFile({
      accountName: 'Vault',
      descriptor: 'wpkh(xpub)',
      keyName: 'Key 2'
    })

    expect(mockShareFile).toHaveBeenCalledWith(
      expect.objectContaining({
        fileContent: 'wpkh(xpub)',
        filename: 'Descriptor_Vault_Key 2_2026-01-02T03:04:05.txt',
        mimeType: 'text/plain'
      })
    )
  })

  it.each([
    ['bitcoin', 'ZPUB'],
    ['signet', 'VPUB']
  ] as const)(
    'names a public key file after its %s format',
    async (network, formatName) => {
      await sharePublicKeyFile({
        accountName: 'Vault',
        format: 'zpub',
        keyIndex: 0,
        network,
        publicKey: 'key'
      })

      expect(mockShareFile).toHaveBeenCalledWith(
        expect.objectContaining({
          fileContent: 'key',
          filename: `PublicKey_Vault_Key1_${formatName}_2026-01-02T03:04:05.txt`
        })
      )
    }
  )
})
