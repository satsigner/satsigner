import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import {
  createChainQueryDatabase,
  parseChainQueryListPage
} from './ingest-chainquery.mjs'

const RICH_HTML = `
<table id="rich-table">
  <thead><tr><th>#</th><th>Address</th><th>Label</th><th>Tags</th><th>Balance (BTC)</th></tr></thead>
  <tbody>
    <tr><td>1</td><td><a href="/address/bc1qexample">bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97</a></td><td>Exchange cold wallet</td><td>exchange cold-wallet</td><td>1,234.5</td></tr>
  </tbody>
</table>`

const MINING_HTML = `
<table id="pool-table">
  <thead><tr><th>Pool</th><th>Reward addresses</th><th>Coinbase tags</th><th></th></tr></thead>
  <tbody>
    <tr>
      <td>Pool A</td>
      <td><a href="/address/1AoYA4NmweQuTVRvTKf4PPLcjwWGHJGSj8">1AoYA4NmweQuTVRvTKf4PPLcjwWGHJGSj8</a><br><a href="/address/1FWk3pn6r3dhzU7Xer1ALQQPGaZwG1LLcm">1FWk3pn6r3dhzU7Xer1ALQQPGaZwG1LLcm</a></td>
      <td>Mined by Pool A</td><td>id 1</td>
    </tr>
    <tr>
      <td>Pool B</td>
      <td><a href="/address/1FWk3pn6r3dhzU7Xer1ALQQPGaZwG1LLcm">1FWk3pn6r3dhzU7Xer1ALQQPGaZwG1LLcm</a></td>
      <td>Mined by Pool B</td><td>id 2</td>
    </tr>
  </tbody>
</table>`

const SANCTIONED_HTML = `
<table><thead><tr><th>Feed</th><th>Jurisdiction</th><th>Last refresh</th></tr></thead>
<tbody><tr><td>OFAC SDN</td><td>United States</td><td>2027-01-02T04:15:13+00:00</td></tr></tbody></table>
<table id="sanctions-table"><thead><tr><th>Address</th><th>Named by</th><th>Label</th><th>Corroboration</th></tr></thead>
<tbody><tr>
  <td><a href="/address/3Lpoy53K625zVeE47ZasiG5jGkAxJ27kh1">3Lpoy53K625zVeE47ZasiG5jGkAxJ27kh1</a></td>
  <td><span class="badge">OFAC SDN</span><span class="badge">UK OFSI</span></td>
  <td>OFAC sanctioned (EXAMPLE)</td>
  <td>on 2 feeds</td>
</tr></tbody></table>`

const EXCHANGE_HTML = `
<table><thead><tr><th>Address</th><th>Type</th><th>Balance (BTC)</th></tr></thead>
<tbody><tr><td>bc1qchctnvmdva5z9vrpxkkxck64v7nmzdtyxsrq64</td><td>wpkh</td><td>12.5</td></tr></tbody></table>
<table><thead><tr><th>Address</th><th>Balance (BTC)</th><th>Custodian</th><th>Snapshot height</th></tr></thead>
<tbody>
  <tr><td>34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo</td><td>248.5</td><td>Binance</td><td>947348</td></tr>
  <tr><td>0x5a52e96bacdabb82fd05763e25335261b270efcb</td><td>10.0</td><td>Binance</td><td>947348</td></tr>
</tbody></table>`

test('parses ChainQuery rich list, sanctions, mining pools, and exchange tables', () => {
  const rich = parseChainQueryListPage(RICH_HTML, 'rich-list')
  assert.equal(rich.entries.length, 1)
  assert.equal(rich.entries[0].category, 'rich_list')
  assert.equal(rich.entries[0].balanceBtc, 1234.5)
  assert.deepEqual(rich.entries[0].tags, ['exchange', 'cold-wallet'])

  const mining = parseChainQueryListPage(MINING_HTML, 'mining-pools')
  assert.equal(mining.entries.length, 2)
  const shared = mining.entries.find(
    (entry) => entry.address === '1FWk3pn6r3dhzU7Xer1ALQQPGaZwG1LLcm'
  )
  assert.equal(shared.label, 'Pool A; Pool B')
  assert.equal(shared.metadata.occurrences.length, 2)

  const sanctions = parseChainQueryListPage(SANCTIONED_HTML, 'sanctioned')
  assert.equal(sanctions.entries.length, 1)
  assert.deepEqual(sanctions.entries[0].metadata.named_by, [
    'OFAC SDN',
    'UK OFSI'
  ])
  assert.equal(sanctions.metadata.feeds[0].feed, 'OFAC SDN')

  const exchange = parseChainQueryListPage(EXCHANGE_HTML, 'exchange-addresses')
  assert.equal(exchange.entries.length, 3)
  assert.equal(exchange.entries[0].label, 'BitMEX')
  assert.equal(exchange.entries[1].label, 'Binance')
  assert.equal(exchange.entries[2].chain, 'ethereum')
})

test('creates an idempotent SQLite address database with lookup and category indexes', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'chainquery-db-'))
  try {
    const outputPath = path.join(dir, 'addresses.sqlite')
    const parsedLists = [
      parseChainQueryListPage(RICH_HTML, 'rich-list'),
      parseChainQueryListPage(SANCTIONED_HTML, 'sanctioned'),
      parseChainQueryListPage(EXCHANGE_HTML, 'exchange-addresses')
    ]
    const fetchedAt = '2027-01-02T12:00:00.000Z'
    const first = createChainQueryDatabase({
      fetchedAt,
      outputPath,
      parsedLists
    })
    assert.equal(first.addressCount, 5)
    assert.equal(first.lists.length, 3)

    const second = createChainQueryDatabase({
      fetchedAt,
      outputPath,
      parsedLists
    })
    assert.equal(second.addressCount, 5)

    const db = new DatabaseSync(outputPath, { readOnly: true })
    try {
      const sanctions = db
        .prepare(
          "SELECT address, label FROM chainquery_addresses WHERE category = 'sanctions'"
        )
        .all()
      assert.equal(sanctions.length, 1)
      assert.equal(sanctions[0].address, '3Lpoy53K625zVeE47ZasiG5jGkAxJ27kh1')
      const lookup = db
        .prepare('SELECT category FROM chainquery_addresses WHERE address = ?')
        .get('34xp4vRoCGJym3xR7yCVPFHoCNxv4Twseo')
      assert.equal(lookup.category, 'exchange')
    } finally {
      db.close()
    }
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})
