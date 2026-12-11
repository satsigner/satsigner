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
  // Time converter (mirrors apps/mobile/app/.../converter/time.tsx + useWorldClock)
  timeAnchor: null,
  timeDirection: 'future',
  timeQuery: '',
  timeLocationIds: null,
  timeHomeId: null,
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

const CT_TARGET_BLOCK_SEC = 600
const CT_HALVING_INTERVAL = 210000
const CT_DIFFICULTY_INTERVAL = 2016
const CT_INITIAL_SUBSIDY_SATS = 5000000000
const CT_MAX_HEIGHT = 1000000000
const CT_DAYS_PER_MEAN_YEAR = 365.2425
const CT_MINUTES_PER_UNIT = {
  minutes: 1,
  hours: 60,
  days: 1440,
  weeks: 10080,
  months: (1440 * CT_DAYS_PER_MEAN_YEAR) / 12,
  years: 1440 * CT_DAYS_PER_MEAN_YEAR
}
const CT_UNIT_ROWS = [
  ['minutes', 'hours'],
  ['days', 'weeks'],
  ['months', 'years']
]
const CT_DEFAULT_HOME_ID = 'london'
const CT_DEFAULT_COMPANIONS = ['london', 'new-york', 'tokyo']
const CT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ctPartsFormatters = new Map()

function ctTip() {
  const height = typeof BLOCK_HEIGHT === 'number' && BLOCK_HEIGHT > 0 ? BLOCK_HEIGHT : 892418
  return { height, timestampSec: Math.floor(Date.now() / 1000) }
}

function ctFormatNumber(num, decimal) {
  const raw = String(num).replace(/[^\d.]/g, '')
  if (!raw) return '0'
  if (raw.includes('.')) {
    let [i, f] = raw.split('.')
    i = i.replace(/^0+/, '') || '0'
    f = f.slice(0, decimal)
    const fmt = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return decimal > 0 ? `${fmt}.${f}` : fmt
  }
  const clean = raw.replace(/^0+/, '') || '0'
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function ctFormatSatsCompact(sats) {
  if (Math.abs(sats) >= 100000000) return `${(sats / 100000000).toFixed(4)} BTC`
  return `${Math.round(sats).toLocaleString('en-US')} sats`
}

function ctFormatDateShort(date) {
  return date.toLocaleString('en-US', {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    year: 'numeric'
  })
}

function ctBuildConversion(anchor, direction, tip) {
  let targetHeight = tip.height
  if (anchor) {
    if (anchor.field === 'height') {
      targetHeight = Math.max(0, Math.round(anchor.value))
    } else {
      const blocks = anchor.field === 'blocks'
        ? Math.round(Math.abs(anchor.value))
        : Math.round((Math.abs(anchor.value) * CT_MINUTES_PER_UNIT[anchor.field]) / 10)
      targetHeight = Math.max(0, direction === 'future' ? tip.height + blocks : tip.height - blocks)
    }
    targetHeight = Math.min(CT_MAX_HEIGHT, targetHeight)
  }
  const distance = Math.abs(targetHeight - tip.height)
  const minutes = distance * 10
  const round2 = (v) => Math.round(v * 100) / 100
  const derived = {
    height: targetHeight,
    blocks: distance,
    minutes: round2(minutes),
    hours: round2(minutes / CT_MINUTES_PER_UNIT.hours),
    days: round2(minutes / CT_MINUTES_PER_UNIT.days),
    weeks: round2(minutes / CT_MINUTES_PER_UNIT.weeks),
    months: round2(minutes / CT_MINUTES_PER_UNIT.months),
    years: round2(minutes / CT_MINUTES_PER_UNIT.years)
  }
  const values = anchor ? { ...derived, [anchor.field]: anchor.value } : derived
  const halvingEpoch = Math.floor(targetHeight / CT_HALVING_INTERVAL)
  const subsidySats = Math.floor(CT_INITIAL_SUBSIDY_SATS / Math.pow(2, halvingEpoch))
  const blocksToHalving = (halvingEpoch + 1) * CT_HALVING_INTERVAL - targetHeight
  const difficultyEpoch = Math.floor(targetHeight / CT_DIFFICULTY_INTERVAL)
  const blocksToRetarget = CT_DIFFICULTY_INTERVAL - (targetHeight % CT_DIFFICULTY_INTERVAL)
  const estimatedDate = new Date((tip.timestampSec + (targetHeight - tip.height) * CT_TARGET_BLOCK_SEC) * 1000)
  return {
    targetHeight,
    distance,
    isTip: distance === 0,
    direction: anchor && anchor.field === 'height' ? (targetHeight < tip.height ? 'past' : 'future') : direction,
    values,
    estimatedDate,
    halvingEpoch,
    subsidySats,
    blocksToHalving,
    difficultyEpoch,
    blocksToRetarget
  }
}

function ctEstimateHeightForDate(date, tip) {
  const deltaSec = date.getTime() / 1000 - tip.timestampSec
  return Math.max(0, Math.min(CT_MAX_HEIGHT, tip.height + Math.round(deltaSec / CT_TARGET_BLOCK_SEC)))
}

function ctZonedParts(timeZone, date) {
  let fmt = ctPartsFormatters.get(timeZone)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      day: 'numeric',
      hour: 'numeric',
      hour12: false,
      minute: 'numeric',
      month: 'numeric',
      timeZone,
      year: 'numeric'
    })
    ctPartsFormatters.set(timeZone, fmt)
  }
  const vals = {}
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== 'literal') vals[part.type] = Number(part.value)
  }
  return {
    year: vals.year,
    month: vals.month,
    day: vals.day,
    hour: vals.hour % 24,
    minute: vals.minute
  }
}

function ctOffsetMinutes(timeZone, date) {
  const p = ctZonedParts(timeZone, date)
  const wallUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  const instant = Math.floor(date.getTime() / 60000) * 60000
  return Math.round((wallUtc - instant) / 60000)
}

function ctStandardOffsetMinutes(timeZone, date) {
  const y = date.getUTCFullYear()
  return Math.min(
    ctOffsetMinutes(timeZone, new Date(Date.UTC(y, 0, 1))),
    ctOffsetMinutes(timeZone, new Date(Date.UTC(y, 6, 1)))
  )
}

function ctZoneAbbr(timeZone, date) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(date)
    return (parts.find((p) => p.type === 'timeZoneName') || {}).value || ''
  } catch (e) {
    return ''
  }
}

function ctFormatOffsetDiff(minutes) {
  if (minutes === 0) return ''
  const sign = minutes > 0 ? '+' : '−'
  const hrs = Math.abs(minutes) / 60
  return `${sign}${Number.isInteger(hrs) ? hrs : hrs.toFixed(2).replace(/0$/, '')}`
}

function ctCities() {
  return typeof ssTimeZoneData !== 'undefined' && Array.isArray(ssTimeZoneData.cities) ? ssTimeZoneData.cities : []
}

function ctResolveLocation(id) {
  const city = ctCities().find((c) => c.id === id)
  if (city) return city
  if (typeof id === 'string' && id.startsWith('zone:')) {
    const tz = id.slice(5)
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz })
      return {
        id,
        name: (tz.split('/').pop() || tz).replace(/_/g, ' '),
        country: tz.split('/')[0].replace(/_/g, ' '),
        timeZone: tz,
        lat: null,
        lon: null
      }
    } catch (e) {
      return null
    }
  }
  return null
}

function ctEnsureSelection() {
  if (r15State.timeLocationIds && r15State.timeLocationIds.length) return
  r15State.timeHomeId = CT_DEFAULT_HOME_ID
  r15State.timeLocationIds = [...CT_DEFAULT_COMPANIONS]
}

function ctNormalize(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/_/g, ' ').toLowerCase()
}

function ctSearchLocations(query, excludeIds) {
  const needle = ctNormalize(query.trim())
  if (!needle) return []
  const excluded = new Set(excludeIds)
  const scored = []
  for (const c of ctCities()) {
    if (excluded.has(c.id)) continue
    const name = ctNormalize(c.name)
    let rank = null
    if (name.startsWith(needle)) rank = 0
    else if (name.includes(needle)) rank = 1
    else if (ctNormalize(c.country).includes(needle)) rank = 2
    else if (ctNormalize(c.timeZone).includes(needle)) rank = 3
    if (rank !== null) scored.push({ city: c, rank })
  }
  scored.sort((a, b) => a.rank - b.rank || a.city.name.localeCompare(b.city.name))
  const cities = scored.slice(0, 6).map((s) => s.city)
  if (cities.length >= 6 || typeof Intl.supportedValuesOf !== 'function') return cities
  const covered = new Set([
    ...ctCities().filter((c) => excluded.has(c.id)).map((c) => c.timeZone),
    ...cities.map((c) => c.timeZone)
  ])
  const zones = []
  try {
    for (const tz of Intl.supportedValuesOf('timeZone')) {
      if (zones.length + cities.length >= 6) break
      const zid = `zone:${tz}`
      if (!covered.has(tz) && !excluded.has(zid) && ctNormalize(tz).includes(needle)) {
        const loc = ctResolveLocation(zid)
        if (loc) zones.push(loc)
      }
    }
  } catch (e) {}
  return [...cities, ...zones]
}

function ctBuildWorldClock(target) {
  ctEnsureSelection()
  const locations = r15State.timeLocationIds.map(ctResolveLocation).filter(Boolean)
  const home = locations.find((l) => l.id === r15State.timeHomeId) || locations[0]
  if (!home) return { columns: [], targetColumn: 3, rows: [], markers: [], homeOffsetMinutes: null, highlightedOffsetsMinutes: [] }
  const homeParts = ctZonedParts(home.timeZone, target)
  const targetMin = Math.floor(target.getTime() / 60000)
  const targetHourStart = (targetMin - homeParts.minute) * 60000
  const columns = Array.from({ length: 7 }, (_, i) => new Date(targetHourStart + (i - 3) * 3600000))
  const homeOffset = ctOffsetMinutes(home.timeZone, target)
  const dateFmt = (tz, d) =>
    new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', timeZone: tz, weekday: 'short' }).format(d)
  const monthFmt = (tz, d) =>
    new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: tz }).format(d).toUpperCase()
  const homeDate = dateFmt(home.timeZone, target)

  const rows = locations.map((loc) => {
    const p = ctZonedParts(loc.timeZone, target)
    const hr12 = p.hour % 12 || 12
    const time = `${hr12}:${String(p.minute).padStart(2, '0')}`
    const meridiem = p.hour < 12 ? t('converter.time.world.am') : t('converter.time.world.pm')
    const date = dateFmt(loc.timeZone, target)
    const zonedCols = columns.map((col) => ctZonedParts(loc.timeZone, col))
    const cells = columns.map((col, idx) => {
      const zp = zonedCols[idx]
      const startsDay = zp.hour === 0 || (idx > 0 && zonedCols[idx - 1].day !== zp.day)
      const period = zp.hour < 6 || zp.hour >= 22 ? 'night' : zp.hour < 8 || zp.hour >= 18 ? 'twilight' : 'day'
      return {
        hour: zp.hour,
        minute: zp.minute,
        period,
        dayStart: startsDay ? { month: monthFmt(loc.timeZone, col), day: zp.day } : null
      }
    })
    return {
      location: loc,
      isHome: loc.id === home.id,
      abbreviation: ctZoneAbbr(loc.timeZone, target),
      offsetLabel: ctFormatOffsetDiff(ctOffsetMinutes(loc.timeZone, target) - homeOffset),
      standardOffsetMinutes: ctStandardOffsetMinutes(loc.timeZone, target),
      time,
      meridiem,
      date,
      isOtherDay: date !== homeDate,
      cells
    }
  })

  const homeRow = rows.find((r) => r.isHome)
  const markers = rows
    .filter((r) => r.location.lat !== null && r.location.lon !== null)
    .map((r) => ({
      id: r.location.id,
      isHome: r.isHome,
      label: r.location.name,
      lat: r.location.lat,
      lon: r.location.lon
    }))

  return {
    columns,
    targetColumn: 3,
    rows,
    markers,
    homeOffsetMinutes: homeRow ? homeRow.standardOffsetMinutes : null,
    highlightedOffsetsMinutes: rows.map((r) => r.standardOffsetMinutes),
    canRemove: locations.length > 1,
    results: ctSearchLocations(r15State.timeQuery, locations.map((l) => l.id))
  }
}

function ctRenderDateWheel(date) {
  const year = date.getFullYear()
  const month = date.getMonth() // 0..11
  const day = date.getDate()
  const maxYear = new Date().getFullYear() + 50
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  const wheelCol = (type, items) =>
    `<div class="ss-date-wheel" data-ct-wheel="${type}">${items
      .map((it) =>
        it === null
          ? `<span class="ss-date-wheel-item"></span>`
          : `<button type="button" class="ss-date-wheel-item${it.selected ? ' is-selected' : ''}" data-ct-pick="${type}" data-ct-val="${it.value}">${ss.esc(it.label)}</button>`
      )
      .join('')}</div>`

  const dayItems = [-1, 0, 1].map((d) => {
    const v = day + d
    if (v < 1 || v > daysInMonth) return null
    return { value: v, label: String(v).padStart(2, '0'), selected: d === 0 }
  })
  const monthItems = [-1, 0, 1].map((d) => {
    const v = month + d
    if (v < 0 || v > 11) return null
    return { value: v, label: CT_MONTH_NAMES[v], selected: d === 0 }
  })
  const yearItems = [-1, 0, 1].map((d) => {
    const v = clamp(year + d, 2009, maxYear)
    if (year + d < 2009 || year + d > maxYear) return null
    return { value: v, label: String(v), selected: d === 0 }
  })

  return `<div class="ss-date-wheels">` +
    `<div class="ss-date-wheels-mark"></div>` +
    `<div class="ss-date-wheels-fade-top"></div>` +
    `<div class="ss-date-wheels-fade-bottom"></div>` +
    wheelCol('day', dayItems) +
    wheelCol('month', monthItems) +
    wheelCol('year', yearItems) +
    `</div>`
}

function ctHomeIcon(filled) {
  return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true"><path d="M4 11L12 4L20 11V20H14.5V14.5H9.5V20H4V11Z" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`
}

registerScreen('converter-time', {
  source: 'app/(authenticated)/(tabs)/(signer,explorer,converter)/converter/time.tsx',
  title: () => t('navigation.item.time'),
  back: 'converter',
  render: () => {
    const tip = ctTip()
    const view = ctBuildConversion(r15State.timeAnchor, r15State.timeDirection, tip)
    const wc = ctBuildWorldClock(view.estimatedDate)
    const dateLabel = view.isTip
      ? t('converter.time.tipNow')
      : view.direction === 'past'
        ? t('converter.time.minedAround')
        : t('converter.time.expectedAround')
    const infoRow = (label, value) =>
      `<div class="ss-time-info-row"><span class="ss-time-info-label">${ss.esc(label)}</span><span class="ss-time-info-value">${ss.esc(value)}</span></div>`

    const unitsHtml = CT_UNIT_ROWS.map(
      ([left, right]) =>
        `<div class="ss-time-unit-row">${[left, right]
          .map(
            (unit) =>
              `<label class="ss-time-unit-cell">` +
              `<input class="ss-time-input-small" inputmode="decimal" data-ct-field="${unit}" value="${ss.esc(ctFormatNumber(view.values[unit], 2))}">` +
              `<span class="ss-time-unit-label">${ss.esc(t(`converter.time.unit.${unit}`))}</span>` +
              `</label>`
          )
          .join('')}</div>`
    ).join('')

    const searchResultsHtml = wc.results
      .map(
        (loc) =>
          `<button type="button" class="ss-wc-search-result" data-ct-add="${ss.esc(loc.id)}">` +
          `<span>${ss.esc(loc.name)}</span>` +
          `<span class="ss-wc-search-result-meta">${ss.esc((loc.country ? `${loc.country} · ` : '') + loc.timeZone.replace(/_/g, ' '))}</span>` +
          `</button>`
      )
      .join('')

    const wcRowsHtml = wc.rows
      .map((row) => {
        const loc = row.location
        const cellsHtml = row.cells
          .map((cell, col) => {
            const isTarget = col === wc.targetColumn
            let inner
            if (cell.dayStart) {
              inner =
                `<div class="ss-wc-cell is-day-start">` +
                `<span class="ss-wc-cell-month">${ss.esc(cell.dayStart.month)}</span>` +
                `<span class="ss-wc-cell-day">${cell.dayStart.day}</span>` +
                `</div>`
            } else {
              const hr = cell.hour % 12 || 12
              const min = cell.minute === 0 ? '' : `<span class="ss-wc-cell-min">${String(cell.minute).padStart(2, '0')}</span>`
              const mer = cell.hour < 12 ? t('converter.time.world.am') : t('converter.time.world.pm')
              inner =
                `<div class="ss-wc-cell is-${cell.period}">` +
                `<span class="ss-wc-cell-hour">${hr}${min}</span>` +
                `<span class="ss-wc-cell-mer">${ss.esc(mer)}</span>` +
                `</div>`
            }
            return `<button type="button" class="ss-wc-cell-slot${isTarget ? ' is-target' : ''}" data-ct-col="${col}" aria-pressed="${isTarget}">${inner}</button>`
          })
          .join('')

        return `<div class="ss-wc-row">` +
          `<div class="ss-wc-header">` +
          `<button type="button" class="ss-wc-action${row.isHome ? ' is-home' : ''}" data-ct-home="${ss.esc(loc.id)}" aria-label="${ss.esc(t('converter.time.world.setHome', { name: loc.name }))}">${ctHomeIcon(row.isHome)}</button>` +
          `<div class="ss-wc-place">` +
          `<div class="ss-wc-place-title"><span class="ss-wc-place-name">${ss.esc(loc.name)}</span>${row.offsetLabel ? `<span class="ss-wc-faint" style="font-size:12px">${ss.esc(row.offsetLabel)}</span>` : ''}</div>` +
          `<span class="ss-wc-faint" style="font-size:11px">${ss.esc(row.abbreviation + (loc.country ? ` · ${loc.country}` : ''))}</span>` +
          `</div>` +
          `<div class="ss-wc-clock">` +
          `<span class="ss-wc-time">${ss.esc(row.time)}<span class="ss-wc-meridiem"> ${ss.esc(row.meridiem)}</span></span>` +
          `<span class="ss-wc-date${row.isOtherDay ? ' is-other-day' : ''}">${ss.esc(row.date)}</span>` +
          `</div>` +
          (wc.canRemove
            ? `<button type="button" class="ss-wc-action" data-ct-remove="${ss.esc(loc.id)}" aria-label="${ss.esc(t('converter.time.world.remove', { name: loc.name }))}">${ss.icon('closeThin', { size: 14 })}</button>`
            : '') +
          `</div>` +
          `<div class="ss-wc-strip">${cellsHtml}</div>` +
          `</div>`
      })
      .join('')

    return `<div class="ss-time-screen">` +
      `<label class="ss-time-input-box">` +
      `<input class="ss-time-input-large" inputmode="numeric" data-ct-field="height" value="${ss.esc(ctFormatNumber(view.values.height, 0))}">` +
      `<span class="ss-time-label-large">${ss.esc(t('converter.time.blockHeight'))}</span>` +
      `</label>` +
      `<div class="ss-time-input-box">` +
      `<input class="ss-time-input-large" inputmode="numeric" data-ct-field="blocks" value="${ss.esc(ctFormatNumber(view.values.blocks, 0))}">` +
      `<span class="ss-time-label-large">${ss.esc(t('converter.time.blocksAway'))}</span>` +
      `<div class="ss-time-dir-row">` +
      ss.button({
        label: t('converter.time.past'),
        variant: 'outline',
        className: view.direction === 'past' && !view.isTip ? 'is-active' : '',
        data: { 'ct-dir': 'past' }
      }) +
      ss.button({
        label: t('converter.time.future'),
        variant: 'outline',
        className: view.direction === 'future' && !view.isTip ? 'is-active' : '',
        data: { 'ct-dir': 'future' }
      }) +
      `</div>` +
      `</div>` +
      `<div class="ss-time-units">${unitsHtml}</div>` +
      `<div class="ss-time-info">` +
      infoRow(dateLabel, ctFormatDateShort(view.estimatedDate)) +
      infoRow(t('converter.time.halvingEpoch'), `#${view.halvingEpoch}`) +
      infoRow(t('converter.time.subsidy'), ctFormatSatsCompact(view.subsidySats)) +
      infoRow(t('converter.time.toHalving'), t('converter.time.blocksCount', { blocks: view.blocksToHalving.toLocaleString('en-US') })) +
      infoRow(t('converter.time.difficultyEpoch'), `#${view.difficultyEpoch}`) +
      infoRow(t('converter.time.toRetarget'), t('converter.time.blocksCount', { blocks: view.blocksToRetarget.toLocaleString('en-US') })) +
      `</div>` +
      `<div class="ss-time-world">` +
      `<div class="ss-time-section-title">${ss.esc(t('converter.time.world.title'))}</div>` +
      ss.timeZoneMap({
        target: view.estimatedDate,
        markers: wc.markers,
        homeOffsetMinutes: wc.homeOffsetMinutes,
        highlightedOffsetsMinutes: wc.highlightedOffsetsMinutes
      }) +
      `<div class="ss-time-attribution">${ss.esc(t('converter.time.world.mapAttribution'))}</div>` +
      `<div class="ss-wc-search">` +
      `<div class="ss-wc-search-row"><div class="ss-wc-search-box">` +
      `<input class="ss-wc-search-input" type="search" id="ct-wc-search" placeholder="${ss.esc(t('converter.time.world.searchPlaceholder'))}" value="${ss.esc(r15State.timeQuery)}">` +
      `<span class="ss-wc-search-icon">${ss.icon('search', { size: 14 })}</span>` +
      `</div></div>` +
      searchResultsHtml +
      `</div>` +
      `<div class="ss-wc-list">${wcRowsHtml}</div>` +
      `<div class="ss-time-world-hint">${ss.esc(t('converter.time.world.hint'))}</div>` +
      `</div>` +
      `<div class="ss-time-date-section">` +
      ctRenderDateWheel(view.estimatedDate) +
      `<div class="ss-time-now-wrap">` +
      ss.button({
        label: t('converter.time.now'),
        variant: 'outline',
        disabled: view.isTip,
        id: 'ct-now-btn'
      }) +
      `</div>` +
      `<div class="ss-time-note">${ss.esc(t('converter.time.estimateNote', { height: tip.height.toLocaleString('en-US') }))}</div>` +
      `</div>` +
      `</div>`
  },
  bind: (body) => {
    let rerendering = false
    const rerenderKeepScroll = (focusSelector) => {
      if (rerendering) return
      rerendering = true
      const y = body.scrollTop
      openKitScreen('converter-time')
      const nextBody = document.getElementById('kit-body')
      if (nextBody) {
        nextBody.scrollTop = y
        if (focusSelector) {
          const el = nextBody.querySelector(focusSelector)
          if (el) {
            el.focus()
            if (el.setSelectionRange) {
              const len = el.value.length
              el.setSelectionRange(len, len)
            }
          }
        }
      }
    }

    body.querySelectorAll('[data-ct-field]').forEach((input) => {
      const commit = () => {
        if (rerendering) return
        const field = input.dataset.ctField
        const raw = input.value.replace(/,/g, '').trim()
        const num = raw === '' ? 0 : Number.parseFloat(raw)
        if (!Number.isFinite(num) || num < 0) return
        const tip = ctTip()
        const view = ctBuildConversion(r15State.timeAnchor, r15State.timeDirection, tip)
        r15State.timeAnchor = { field, value: num }
        r15State.timeDirection = view.direction
        rerenderKeepScroll()
      }
      input.onchange = commit
      input.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }
    })

    body.querySelectorAll('[data-ct-dir]').forEach((btn) => {
      btn.onclick = () => {
        const nextDir = btn.dataset.ctDir
        const tip = ctTip()
        const view = ctBuildConversion(r15State.timeAnchor, r15State.timeDirection, tip)
        if (r15State.timeAnchor && r15State.timeAnchor.field === 'height') {
          r15State.timeAnchor = { field: 'blocks', value: view.distance }
        }
        r15State.timeDirection = nextDir
        rerenderKeepScroll()
      }
    })

    body.querySelectorAll('[data-ct-col]').forEach((btn) => {
      btn.onclick = () => {
        const col = Number(btn.dataset.ctCol)
        const tip = ctTip()
        const view = ctBuildConversion(r15State.timeAnchor, r15State.timeDirection, tip)
        const wc = ctBuildWorldClock(view.estimatedDate)
        const targetStart = wc.columns[wc.targetColumn]
        const colStart = wc.columns[col]
        if (!targetStart || !colStart) return
        const minutesIntoHour = view.estimatedDate.getTime() - targetStart.getTime()
        const nextDate = new Date(colStart.getTime() + minutesIntoHour)
        r15State.timeAnchor = { field: 'height', value: ctEstimateHeightForDate(nextDate, tip) }
        rerenderKeepScroll()
      }
    })

    body.querySelectorAll('[data-ct-home]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.ctHome
        ctEnsureSelection()
        if (!r15State.timeLocationIds.includes(id)) return
        r15State.timeHomeId = id
        r15State.timeLocationIds = [id, ...r15State.timeLocationIds.filter((x) => x !== id)]
        rerenderKeepScroll()
      }
    })

    body.querySelectorAll('[data-ct-remove]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.ctRemove
        ctEnsureSelection()
        const next = r15State.timeLocationIds.filter((x) => x !== id)
        if (!next.length) return
        r15State.timeLocationIds = next
        if (r15State.timeHomeId === id) r15State.timeHomeId = next[0]
        rerenderKeepScroll()
      }
    })

    body.querySelectorAll('[data-ct-add]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.ctAdd
        ctEnsureSelection()
        if (!r15State.timeLocationIds.includes(id)) {
          r15State.timeLocationIds = [...r15State.timeLocationIds, id]
        }
        r15State.timeQuery = ''
        rerenderKeepScroll()
      }
    })

    const searchInput = body.querySelector('#ct-wc-search')
    if (searchInput) {
      searchInput.oninput = () => {
        r15State.timeQuery = searchInput.value
        rerenderKeepScroll('#ct-wc-search')
      }
    }

    body.querySelectorAll('[data-ct-pick]').forEach((btn) => {
      btn.onclick = () => {
        const kind = btn.dataset.ctPick
        const val = Number(btn.dataset.ctVal)
        const tip = ctTip()
        const view = ctBuildConversion(r15State.timeAnchor, r15State.timeDirection, tip)
        const tipDate = new Date(tip.timestampSec * 1000)
        const cur = new Date(view.estimatedDate)
        let y = cur.getFullYear()
        let m = cur.getMonth()
        let d = cur.getDate()
        if (kind === 'year') y = val
        if (kind === 'month') m = val
        if (kind === 'day') d = val
        const maxDay = new Date(y, m + 1, 0).getDate()
        const next = new Date(y, m, Math.min(d, maxDay), tipDate.getHours(), tipDate.getMinutes(), 0, 0)
        r15State.timeAnchor = { field: 'height', value: ctEstimateHeightForDate(next, tip) }
        rerenderKeepScroll()
      }
    })

    const nowBtn = body.querySelector('#ct-now-btn')
    if (nowBtn) {
      nowBtn.onclick = () => {
        r15State.timeAnchor = null
        rerenderKeepScroll()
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
