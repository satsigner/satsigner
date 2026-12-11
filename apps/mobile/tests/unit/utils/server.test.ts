import type { Server } from '@/types/settings/blockchain'
import {
  findListedServer,
  isSameServer,
  isSameServerEndpoint
} from '@/utils/server'

const HOME = {
  backend: 'electrum' as const,
  name: 'Home',
  url: 'tcp://umbrel.local:50001'
}

const PRESET: Server = {
  backend: 'esplora',
  name: 'Mempool Testnet4',
  network: 'testnet',
  url: 'https://mempool.space/testnet4/api'
}

describe('isSameServerEndpoint', () => {
  it('matches the same backend and url whatever the name', () => {
    expect(isSameServerEndpoint(HOME, { ...HOME, name: 'Renamed' })).toBe(true)
  })

  it('tells apart a different backend or url', () => {
    expect(isSameServerEndpoint(HOME, { ...HOME, backend: 'esplora' })).toBe(
      false
    )
    expect(
      isSameServerEndpoint(HOME, { ...HOME, url: 'tcp://other.local:50001' })
    ).toBe(false)
  })
})

describe('isSameServer', () => {
  it('matches the same saved entry', () => {
    expect(isSameServer(HOME, { ...HOME })).toBe(true)
  })

  it('tells apart the same endpoint saved under another name', () => {
    expect(isSameServer(HOME, { ...HOME, name: 'Renamed' })).toBe(false)
  })
})

describe('findListedServer', () => {
  it('picks the exact entry over a preset on the same endpoint', () => {
    const custom = { ...PRESET, name: 'Mine' }

    expect(findListedServer([PRESET, custom], { ...custom })).toBe(custom)
  })

  it('falls back to the row on the same endpoint when the name differs', () => {
    expect(findListedServer([PRESET], { ...PRESET, name: 'Mempool' })).toBe(
      PRESET
    )
  })

  it('finds nothing for an endpoint that is not listed', () => {
    expect(
      findListedServer([PRESET], { ...PRESET, url: 'https://other.example' })
    ).toBeUndefined()
  })
})
