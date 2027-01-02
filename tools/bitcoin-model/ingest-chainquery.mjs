import { mkdir, readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const WORKSPACE_ROOT =
  process.env.SATSIGNER_MODEL_DIR ||
  path.join(os.homedir(), '.cache', 'satsigner-models')

const BASE_URL = 'https://chainquery.com'
const USER_AGENT =
  'Satsigner-Model-Ingest/0.1 (+https://github.com/satsigner/satsigner)'
const FETCH_TIMEOUT_MS = 30_000
const FETCH_DELAY_MS = 250

const BITCOIN_ADDRESS_RE =
  /\b(?:bc1[a-zA-Z0-9]{11,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g
const ETHEREUM_ADDRESS_RE = /\b0x[0-9a-fA-F]{40}\b/g

export const CHAINQUERY_LISTS = [
  { slug: 'rich-list', title: 'Rich List, Top 100 BTC Holders' },
  { slug: 'exchange-addresses', title: 'Exchange Addresses' },
  { slug: 'mining-pools', title: 'Mining Pool Reward Addresses' },
  { slug: 'lost-coins', title: 'Lost / Burned Coins' },
  { slug: 'satoshi', title: "Satoshi's Coins" },
  { slug: 'quantum-at-risk', title: 'Quantum At-Risk Addresses' },
  { slug: 'sanctioned', title: 'Sanctioned Wallets' }
]

function decodeEntities(value) {
  return value
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
}

export function stripHtml(value) {
  return decodeEntities(
    String(value || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim()
}

function parseTables(html) {
  const tables = []
  for (const tableMatch of String(html).matchAll(
    /<table\b[^>]*>([\s\S]*?)<\/table>/gi
  )) {
    const rows = []
    for (const rowMatch of tableMatch[1].matchAll(
      /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi
    )) {
      const cells = []
      for (const cellMatch of rowMatch[1].matchAll(
        /<(t[dh])\b[^>]*>([\s\S]*?)<\/t[dh]>/gi
      )) {
        cells.push({
          html: cellMatch[2],
          tag: cellMatch[1].toLowerCase(),
          text: stripHtml(cellMatch[2])
        })
      }
      if (cells.length > 0) {
        rows.push(cells)
      }
    }
    tables.push(rows)
  }
  return tables
}

function dataRows(table) {
  return table.filter((row) => row.some((cell) => cell.tag === 'td'))
}

function cleanLabel(value) {
  const text = String(value || '').trim()
  if (!text || text === '—' || text === '-' || text === 'N/A') {
    return null
  }
  return text
}

function toNumber(value) {
  const normalized = String(value || '')
    .replaceAll(',', '')
    .trim()
  if (!normalized) {
    return null
  }
  const num = Number(normalized)
  return Number.isFinite(num) ? num : null
}

function extractAddresses(...texts) {
  const found = new Set()
  for (const text of texts) {
    const value = String(text || '')
    for (const match of value.matchAll(BITCOIN_ADDRESS_RE)) {
      found.add(match[0])
    }
    for (const match of value.matchAll(ETHEREUM_ADDRESS_RE)) {
      found.add(match[0])
    }
  }
  return [...found]
}

function chainForAddress(address) {
  return /^0x[0-9a-fA-F]{40}$/.test(address) ? 'ethereum' : 'bitcoin'
}

function makeEntry({
  address,
  category,
  label = null,
  metadata = {},
  tags = [],
  balanceBtc = null
}) {
  return {
    address,
    balanceBtc,
    category,
    chain: chainForAddress(address),
    label: cleanLabel(label),
    metadata,
    tags
  }
}

function parseRichList(html) {
  const table = parseTables(html)[0] || []
  const entries = []
  for (const row of dataRows(table)) {
    const address = row[1]?.text
    if (!address) {
      continue
    }
    const tags = row[3]?.text ? row[3].text.split(/\s+/).filter(Boolean) : []
    entries.push(
      makeEntry({
        address,
        balanceBtc: toNumber(row[4]?.text),
        category: 'rich_list',
        label: row[2]?.text,
        metadata: { rank: toNumber(row[0]?.text), tags },
        tags
      })
    )
  }
  return { entries, metadata: { table: 'rich-list' } }
}

function parseExchangeAddresses(html) {
  const tables = parseTables(html)
  const entries = []
  const porTable = tables[0] || []
  for (const row of dataRows(porTable)) {
    const address = row[0]?.text
    if (!address) {
      continue
    }
    entries.push(
      makeEntry({
        address,
        balanceBtc: toNumber(row[2]?.text),
        category: 'exchange',
        label: 'BitMEX',
        metadata: { custodian: 'BitMEX', type: row[1]?.text || null },
        tags: ['exchange', 'bitmex', 'proof-of-reserves']
      })
    )
  }
  const binanceTable = tables[1] || []
  for (const row of dataRows(binanceTable)) {
    const address = row[0]?.text
    if (!address) {
      continue
    }
    const custodian = cleanLabel(row[2]?.text) || 'Binance'
    entries.push(
      makeEntry({
        address,
        balanceBtc: toNumber(row[1]?.text),
        category: 'exchange',
        label: custodian,
        metadata: {
          custodian,
          snapshot_height: toNumber(row[3]?.text)
        },
        tags: ['exchange', 'binance', 'proof-of-reserves']
      })
    )
  }
  return { entries, metadata: { sections: ['BitMEX (PoR)', 'Binance (PoR)'] } }
}

function parseMiningPools(html) {
  const table = parseTables(html)[0] || []
  const entries = []
  for (const row of dataRows(table)) {
    const pool = row[0]?.text
    if (!pool) {
      continue
    }
    const addresses = extractAddresses(row[1]?.html, row[1]?.text)
    const coinbaseTags = row[2]?.text ? [row[2].text] : []
    for (const address of addresses) {
      entries.push(
        makeEntry({
          address,
          category: 'mining_pool',
          label: pool,
          metadata: {
            coinbase_tags: coinbaseTags,
            pool,
            pool_id: row[3]?.text || null
          },
          tags: ['mining-pool', ...coinbaseTags]
        })
      )
    }
  }
  return { entries, metadata: { pools: dataRows(table).length } }
}

function parseLostCoins(html) {
  const tables = parseTables(html)
  const byAddress = new Map()
  for (const row of dataRows(tables[0] || [])) {
    const address = row[0]?.text
    if (!address) {
      continue
    }
    byAddress.set(
      address,
      makeEntry({
        address,
        balanceBtc: toNumber(row[1]?.text),
        category: 'lost_coin',
        label: 'Lost / burned address',
        metadata: {
          encoding: row[4]?.text || null,
          first_seen_height: toNumber(row[3]?.text),
          tx_count: toNumber(row[2]?.text)
        },
        tags: ['lost', 'burn']
      })
    )
  }
  for (const row of dataRows(tables[1] || [])) {
    const address = row[0]?.text
    if (!address) {
      continue
    }
    const note = row[2]?.text || null
    const existing = byAddress.get(address)
    if (existing) {
      existing.metadata.notes = note
      continue
    }
    byAddress.set(
      address,
      makeEntry({
        address,
        balanceBtc: toNumber(row[1]?.text),
        category: 'lost_coin',
        label: 'Lost / burned address',
        metadata: { notes: note },
        tags: ['lost', 'burn']
      })
    )
  }
  return { entries: [...byAddress.values()], metadata: { notes: true } }
}

function parseSatoshi(html) {
  const table = parseTables(html)[0] || []
  const entries = []
  for (const row of dataRows(table)) {
    const address = row[1]?.text
    if (!address) {
      continue
    }
    entries.push(
      makeEntry({
        address,
        balanceBtc: toNumber(row[2]?.text),
        category: 'satoshi',
        label: "Satoshi's Coins (Patoshi pattern)",
        metadata: {
          block_height: toNumber(row[0]?.text),
          confidence: 0.7,
          script_type: row[3]?.text || null
        },
        tags: ['satoshi', 'patoshi', 'heuristic-attribution']
      })
    )
  }
  return {
    entries,
    metadata: { confidence: 0.7, attribution: 'Patoshi pattern heuristic' }
  }
}

function parseQuantumAtRisk(html) {
  const table = parseTables(html)[0] || []
  const entries = []
  for (const row of dataRows(table)) {
    const address = row[0]?.text
    if (!address) {
      continue
    }
    const entity = cleanLabel(row[2]?.text)
    entries.push(
      makeEntry({
        address,
        balanceBtc: toNumber(row[1]?.text),
        category: 'quantum_at_risk',
        label: entity || 'Quantum at-risk address',
        metadata: {
          entity,
          exposure: row[3]?.text || null,
          revealed_height: toNumber(row[5]?.text),
          script_type: row[4]?.text || null
        },
        tags: [
          'quantum-at-risk',
          row[3]?.text || null,
          row[4]?.text || null
        ].filter(Boolean)
      })
    )
  }
  return {
    entries,
    metadata: {
      exposure: 'P2PK, P2TR, or reused hashed script with revealed pubkey'
    }
  }
}

function parseSanctioned(html) {
  const tables = parseTables(html)
  const feedRows = dataRows(tables[0] || []).map((row) => ({
    feed: row[0]?.text,
    jurisdiction: row[1]?.text,
    last_refresh: row[2]?.text
  }))
  const entries = []
  for (const row of dataRows(tables[1] || [])) {
    const address = row[0]?.text
    if (!address) {
      continue
    }
    const namedBy = [
      ...String(row[1]?.html || '').matchAll(
        /<span\b[^>]*>([\s\S]*?)<\/span>/gi
      )
    ]
      .map((match) => stripHtml(match[1]))
      .filter(Boolean)
    if (namedBy.length === 0 && row[1]?.text) {
      namedBy.push(row[1].text)
    }
    entries.push(
      makeEntry({
        address,
        category: 'sanctions',
        label: row[2]?.text,
        metadata: {
          corroboration: row[3]?.text || null,
          feeds: feedRows,
          named_by: namedBy
        },
        tags: ['sanctions']
      })
    )
  }
  return { entries, metadata: { feeds: feedRows } }
}

const PARSERS = {
  'exchange-addresses': parseExchangeAddresses,
  'lost-coins': parseLostCoins,
  'mining-pools': parseMiningPools,
  'quantum-at-risk': parseQuantumAtRisk,
  'rich-list': parseRichList,
  sanctioned: parseSanctioned,
  satoshi: parseSatoshi
}

function dedupeEntries(entries) {
  const byAddress = new Map()
  const occurrencesByAddress = new Map()
  for (const entry of entries) {
    const snapshot = {
      balanceBtc: entry.balanceBtc,
      label: entry.label,
      metadata: { ...(entry.metadata || {}) }
    }
    const existing = byAddress.get(entry.address)
    if (!existing) {
      byAddress.set(entry.address, {
        ...entry,
        metadata: { ...(entry.metadata || {}) },
        tags: [...(entry.tags || [])]
      })
      occurrencesByAddress.set(entry.address, [snapshot])
      continue
    }
    const occurrences = occurrencesByAddress.get(entry.address)
    occurrences.push(snapshot)
    existing.tags = [...new Set([...existing.tags, ...(entry.tags || [])])]
    if (entry.label && existing.label && entry.label !== existing.label) {
      const labels = new Set(existing.label.split('; ').filter(Boolean))
      labels.add(entry.label)
      existing.label = [...labels].join('; ')
    } else if (!existing.label && entry.label) {
      existing.label = entry.label
    }
    if (
      typeof entry.balanceBtc === 'number' &&
      (typeof existing.balanceBtc !== 'number' ||
        entry.balanceBtc > existing.balanceBtc)
    ) {
      existing.balanceBtc = entry.balanceBtc
    }
    existing.metadata.occurrences = occurrences
  }
  return [...byAddress.values()]
}

export function parseChainQueryListPage(html, slug) {
  const parser = PARSERS[slug]
  if (!parser) {
    throw new Error(`Unsupported ChainQuery list: ${slug}`)
  }
  const { entries, metadata } = parser(html)
  return {
    entries: dedupeEntries(entries),
    metadata,
    slug,
    sourceUrl: `${BASE_URL}/lists/${slug}`
  }
}

export function listPageUrl(slug) {
  return `${BASE_URL}/lists/${slug}`
}

async function fetchPage(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`)
    }
    return await response.text()
  } finally {
    clearTimeout(timer)
  }
}

export function createChainQueryDatabase({
  outputPath,
  parsedLists,
  fetchedAt
}) {
  const parent = path.dirname(outputPath)
  const db = new DatabaseSync(outputPath)
  db.exec(`
    CREATE TABLE IF NOT EXISTS chainquery_lists (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_url TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      entry_count INTEGER NOT NULL,
      metadata TEXT
    );
    CREATE TABLE IF NOT EXISTS chainquery_addresses (
      address TEXT NOT NULL,
      list_slug TEXT NOT NULL,
      label TEXT,
      category TEXT NOT NULL,
      tags TEXT,
      balance_btc REAL,
      chain TEXT NOT NULL,
      metadata TEXT,
      source_url TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      UNIQUE(list_slug, address),
      FOREIGN KEY (list_slug) REFERENCES chainquery_lists(slug)
    );
    CREATE INDEX IF NOT EXISTS idx_chainquery_addresses_address
      ON chainquery_addresses(address);
    CREATE INDEX IF NOT EXISTS idx_chainquery_addresses_category
      ON chainquery_addresses(category);
    CREATE INDEX IF NOT EXISTS idx_chainquery_addresses_list
      ON chainquery_addresses(list_slug);
  `)

  const upsertList = db.prepare(`
    INSERT INTO chainquery_lists (slug, title, source_url, fetched_at, entry_count, metadata)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      title = excluded.title,
      source_url = excluded.source_url,
      fetched_at = excluded.fetched_at,
      entry_count = excluded.entry_count,
      metadata = excluded.metadata
  `)
  const deleteEntries = db.prepare(
    'DELETE FROM chainquery_addresses WHERE list_slug = ?'
  )
  const insertAddress = db.prepare(`
    INSERT INTO chainquery_addresses
      (address, list_slug, label, category, tags, balance_btc, chain, metadata, source_url, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  db.exec('BEGIN')
  try {
    for (const parsed of parsedLists) {
      const title =
        CHAINQUERY_LISTS.find((item) => item.slug === parsed.slug)?.title ||
        parsed.slug
      upsertList.run(
        parsed.slug,
        title,
        parsed.sourceUrl,
        fetchedAt,
        parsed.entries.length,
        JSON.stringify(parsed.metadata || {})
      )
      deleteEntries.run(parsed.slug)
      for (const entry of parsed.entries) {
        insertAddress.run(
          entry.address,
          parsed.slug,
          entry.label,
          entry.category,
          JSON.stringify(entry.tags || []),
          entry.balanceBtc,
          entry.chain,
          JSON.stringify(entry.metadata || {}),
          parsed.sourceUrl,
          fetchedAt
        )
      }
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally {
    db.close()
  }

  // Ensure the database file is usable after the transaction closes.
  const check = new DatabaseSync(outputPath, { readOnly: true })
  try {
    const row = check
      .prepare(
        'SELECT COUNT(*) AS addressCount, COUNT(DISTINCT address) AS uniqueAddresses FROM chainquery_addresses'
      )
      .get()
    const lists = check
      .prepare('SELECT slug, entry_count FROM chainquery_lists ORDER BY slug')
      .all()
    return {
      addressCount: Number(row.addressCount),
      databasePath: outputPath,
      lists: lists.map((item) => ({
        entries: Number(item.entry_count),
        slug: item.slug
      })),
      uniqueAddresses: Number(row.uniqueAddresses)
    }
  } finally {
    check.close()
  }
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    const current = argv[i]
    if (!current.startsWith('--')) {
      continue
    }
    const key = current.slice(2)
    const next = argv[i + 1]
    if (!next || next.startsWith('--')) {
      args[key] = true
    } else {
      args[key] = next
      i += 1
    }
  }
  return args
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const requestedSlugs = args.slug
    ? String(args.slug)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    : CHAINQUERY_LISTS.map((item) => item.slug)
  for (const slug of requestedSlugs) {
    if (!PARSERS[slug]) {
      throw new Error(`Unsupported ChainQuery list: ${slug}`)
    }
  }

  const fetchedAt = new Date().toISOString()
  const parsedLists = []
  for (const [index, slug] of requestedSlugs.entries()) {
    const html = args['fixture-dir']
      ? await readFile(
          path.join(String(args['fixture-dir']), `${slug}.html`),
          'utf8'
        )
      : await fetchPage(listPageUrl(slug))
    if (!args['fixture-dir'] && index > 0) {
      await new Promise((resolve) => setTimeout(resolve, FETCH_DELAY_MS))
    }
    const parsed = parseChainQueryListPage(html, slug)
    parsedLists.push(parsed)
  }

  const outputPath =
    typeof args.out === 'string'
      ? path.resolve(args.out)
      : path.join(WORKSPACE_ROOT, 'databases', 'chainquery-addresses.sqlite')
  await mkdir(path.dirname(outputPath), { recursive: true })
  const summary = createChainQueryDatabase({
    fetchedAt,
    outputPath,
    parsedLists
  })
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`)
    process.exitCode = 1
  })
}
