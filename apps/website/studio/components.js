/* SS component kit: one render function per app component, returning HTML strings.
   Props mirror the React Native props so screens read like the app source:

     ss.vstack({ gap: 'lg' },
       ss.text({ size: 'lg', weight: 'medium' }, t('account.name')),
       ss.button({ label: t('common.continue'), variant: 'secondary', go: 'preview' }))

   `go` sets data-go, which screen.js already routes. Needs generated/icons.js. */

const ss = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const cls = (...names) => names.filter(Boolean).join(' ')

  // Shared attributes: go (route), id, class, style, data (object), aria label.
  function attrs(p = {}) {
    const out = []
    if (p.go) out.push(`data-go="${esc(p.go)}"`)
    if (p.id) out.push(`id="${esc(p.id)}"`)
    if (p.style) out.push(`style="${esc(p.style)}"`)
    if (p.label && p.ariaLabel !== false && p.iconOnly) out.push(`aria-label="${esc(p.label)}"`)
    for (const [k, v] of Object.entries(p.data || {})) out.push(`data-${k}="${esc(v)}"`)
    return out.length ? ' ' + out.join(' ') : ''
  }
  const kids = (list) => list.flat(Infinity).filter((c) => c != null && c !== false).join('')

  function icon(name, { width, height, size, className } = {}) {
    const svg = (typeof ssIcons !== 'undefined' && ssIcons[name]) || ''
    if (!svg) console.warn(`ss.icon: unknown icon '${name}'`)
    const w = width ?? size ?? 16
    const h = height ?? size ?? w
    return `<span class="${cls('ss-icon', className)}" style="width:${w}px;height:${h}px" aria-hidden="true">${svg}</span>`
  }

  function text(p = {}, ...children) {
    if (typeof p === 'string') return text({}, p)
    const tag = p.as || 'p'
    return `<${tag} class="${cls(
      'ss-text',
      p.color && p.color !== 'white' && `is-${p.color}`,
      p.size && p.size !== 'sm' && `s-${p.size}`,
      p.weight && p.weight !== 'regular' && `w-${p.weight}`,
      p.type === 'mono' && 'is-mono',
      p.uppercase && 'is-uppercase',
      p.center && 'is-center',
      p.className
    )}"${attrs(p)}>${children.length ? kids(children) : esc(p.text)}</${tag}>`
  }

  const glass = (kind) => `<span class="ss-glass is-${kind}"><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i></span>`

  function button(p = {}) {
    const v = p.variant || 'default'
    const variant = v === 'default' && p.withSelect ? 'select' : v
    const body = p.loading
      ? '<span class="ss-spinner"></span>'
      : p.icon
        ? `<span class="ss-button-label">${p.icon}</span>`
        : `<span class="ss-button-label">${esc(p.label)}</span>`
    return `<button type="button" class="${cls(
      'ss-button',
      `v-${variant}`,
      p.uppercase !== false && 'is-uppercase',
      p.className
    )}"${p.disabled || p.loading ? ' disabled' : ''}${attrs(p)}>${
      v === 'outline' ? glass('outline') : v === 'elevated' ? glass('elevated') : ''
    }${body}${p.withSelect ? icon('chevronDown', { width: 11.6, height: 5, className: 'ss-select-chevron' }) : ''}</button>`
  }

  function iconButton(p = {}, ...children) {
    return `<button type="button" class="${cls('ss-icon-button', p.rounded && 'is-rounded', p.className)}"${
      p.label ? ` aria-label="${esc(p.label)}"` : ''
    }${attrs(p)}>${kids(children)}</button>`
  }

  // Always set --gap (default md) so nested stacks don't inherit a parent's gap.
  const gapVar = (axis, gap) => `--gap:var(--layout-${axis}-stack-gap-${gap || 'md'});`

  function vstack(p = {}, ...children) {
    return `<div class="${cls('ss-vstack', p.justifyBetween && 'is-between', p.itemsCenter && 'is-center', p.widthFull && 'is-full', p.className)}"${attrs({
      ...p,
      style: gapVar('v', p.gap) + (p.style || '')
    })}>${kids(children)}</div>`
  }

  function hstack(p = {}, ...children) {
    return `<div class="${cls('ss-hstack', p.justifyBetween && 'is-between', p.justifyEvenly && 'is-evenly', p.className)}"${attrs({
      ...p,
      style: gapVar('h', p.gap) + (p.style || '')
    })}>${kids(children)}</div>`
  }

  function mainLayout(p = {}, ...children) {
    return `<div class="${cls('ss-main', p.className)}"${attrs(p)}>${kids(children)}</div>`
  }

  function textInput(p = {}) {
    return `<label class="${cls(
      'ss-input',
      p.variant === 'outline' && 'is-outline',
      p.size === 'small' && 'is-small',
      p.align === 'left' && 'is-left',
      p.status && `is-${p.status}`,
      p.actionRight && 'has-action',
      p.className
    )}"${attrs(p)}>${
      p.multiline
        ? `<textarea rows="4"${p.name ? ` name="${esc(p.name)}"` : ''} placeholder="${esc(p.placeholder)}" class="${p.mono ? 'is-mono' : ''}"${p.readOnly ? ' readonly' : ''}>${esc(p.value)}</textarea>`
        : `<input${p.name ? ` name="${esc(p.name)}"` : ''} value="${esc(p.value)}" placeholder="${esc(p.placeholder)}"${p.readOnly ? ' readonly' : ''}${
            p.inputMode ? ` inputmode="${esc(p.inputMode)}"` : ''
          }>`
    }${
      p.actionRight ? `<span class="ss-input-action">${p.actionRight}</span>` : ''
    }${p.error ? `<p class="ss-input-note is-error">${esc(p.error)}</p>` : ''}${
      p.warning ? `<p class="ss-input-note is-warning">${esc(p.warning)}</p>` : ''
    }</label>`
  }

  function checkbox(p = {}) {
    return `<button type="button" role="checkbox" aria-checked="${!!p.selected}" class="${cls('ss-checkbox', p.selected && 'is-on', p.className)}"${
      p.disabled ? ' disabled' : ''
    } data-ss-toggle${attrs(p)}><span class="ss-checkbox-box"></span>${
      p.label
        ? `<span class="ss-checkbox-copy">${text({ size: 'lg', color: p.disabled ? 'muted' : 'white', as: 'span' }, esc(p.label))}${
            p.description ? text({ color: 'muted', as: 'span' }, esc(p.description)) : ''
          }</span>`
        : ''
    }</button>`
  }

  // Radio buttons with the same `group` deselect each other.
  function radio(p = {}) {
    return `<button type="button" role="radio" aria-checked="${!!p.selected}" class="${cls(
      'ss-radio',
      p.variant === 'outline' && 'is-outline',
      p.selected && 'is-on',
      p.className
    )}"${p.disabled ? ' disabled' : ''}${p.group ? ` data-ss-radio="${esc(p.group)}"` : ''}${attrs(p)}>${
      p.variant === 'outline' ? glass('outline') : ''
    }${p.loading ? '<span class="ss-spinner"></span>' : `<span>${esc(p.label)}</span>`}</button>`
  }

  function separator(p = {}) {
    return `<div class="${cls('ss-separator', p.color === 'grayDark' && 'is-dark', p.className)}"${attrs(p)}></div>`
  }

  function form(p = {}, ...children) {
    return `<div class="${cls('ss-form', p.className)}"${attrs(p)}>${kids(children)}</div>`
  }
  form.item = (p = {}, ...children) => `<div class="${cls('ss-form-item', p.className)}"${attrs(p)}>${kids(children)}</div>`
  form.label = (p = {}) => `<p class="ss-form-label">${esc(p.label)}</p>`

  function loader() {
    return '<span class="ss-spinner" role="status" aria-label="Loading"></span>'
  }

  // Modals start hidden; open with ss.open(id). The close button runs ss.close.
  function modal(p = {}, ...children) {
    const close = p.showLabel === false ? '' : button({ label: p.label || t('common.cancel'), variant: p.closeButtonVariant || 'ghost', data: { 'ss-close': '' } })
    return `<div class="${cls('ss-modal', p.fullOpacity && 'is-opaque')}" id="${esc(p.id)}"${p.visible ? '' : ' hidden'}>${vstack(
      { justifyBetween: true, itemsCenter: true },
      kids(children),
      close
    )}</div>`
  }

  function clipboardCopy(p = {}, ...children) {
    return `<span class="ss-copy" data-ss-copy="${esc(p.text)}">${kids(children)}</span>`
  }

  // --- behaviour (one delegated listener for everything the kit renders) ---

  function toast(message, host) {
    const root = host || document.querySelector('.phone, .screen, body')
    const el = document.createElement('div')
    el.className = 'ss-toast'
    el.textContent = message
    root.appendChild(el)
    setTimeout(() => el.remove(), 1600)
  }

  const open = (id) => document.getElementById(id)?.removeAttribute('hidden')
  const close = (id) => document.getElementById(id)?.setAttribute('hidden', '')

  document.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-ss-toggle]')
    if (toggle && !toggle.disabled) {
      const on = toggle.classList.toggle('is-on')
      toggle.setAttribute('aria-checked', on)
    }
    const r = e.target.closest('[data-ss-radio]')
    if (r && !r.disabled) {
      const scope = r.closest('.ss-vstack, .ss-hstack, section, body')
      scope.querySelectorAll(`[data-ss-radio="${r.dataset.ssRadio}"]`).forEach((b) => {
        b.classList.toggle('is-on', b === r)
        b.setAttribute('aria-checked', b === r)
      })
    }
    const c = e.target.closest('[data-ss-close]')
    if (c) c.closest('.ss-modal')?.setAttribute('hidden', '')
    const copy = e.target.closest('[data-ss-copy]')
    if (copy && !copy.querySelector('button:disabled')) {
      const host = copy.closest('.ss-main, section') || undefined
      const write = navigator.clipboard ? navigator.clipboard.writeText(copy.dataset.ssCopy) : Promise.reject()
      write.then(
        () => toast(t('common.copiedToClipboard'), host),
        () => toast(t('common.copyFailed'), host)
      )
    }
  })


  // --- amounts, addresses, details (batch 2) ---

  const PRIVACY_MASK = '••••'
  const isPrivacyOn = () => typeof privacyMode !== 'undefined' && !!privacyMode
  const maskIfPrivate = (value) => (isPrivacyOn() ? PRIVACY_MASK : value)
  const fmt = (n, decimals = 0, pad = false) => {
    const v = Number(n).toLocaleString('en-US', { minimumFractionDigits: pad ? decimals : 0, maximumFractionDigits: decimals })
    return v
  }
  // Fixture price used by amount inputs; screens may overwrite ss.price.
  const price = { fiat: 'USD', btc: 100000 }
  const satsToFiat = (sats) => (sats / 1e8) * price.btc

  const SAT_SIZES = { xxs: 9, xs: 10, sm: 12, md: 14, lg: 16, xl: 18, '2xl': 20, '3xl': 24, '4xl': 30, '5xl': 36, '6xl': 42, '7xl': 50, '8xl': 62 }

  // settings/features/currencyFormatting.tsx — sfState is the prototype store.
  function moneyPrefs(p = {}) {
    const globalUnit = typeof sfState !== 'undefined' && sfState.currencyUnit === 'btc' ? 'btc' : 'sats'
    const globalPad = typeof sfState !== 'undefined' && !!sfState.zeroPadding
    const currency = p.currency || globalUnit
    const useZeroPadding = p.useZeroPadding !== undefined ? p.useZeroPadding : globalPad
    return { currency, pad: !!(useZeroPadding || currency === 'btc') }
  }

  // utils/format formatNumber, then SSStyledSatText's second group pass.
  function moneyText(amount, p = {}) {
    const { pad } = moneyPrefs(p)
    const decimals = p.decimals ?? 0
    const n = Number(amount) || 0
    const formatted = pad
      ? (n / 1e8).toFixed(8)
      : n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    const [integerPart, decimalPart] = formatted.split('.')
    const integer = integerPart.replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1 ')
    const joined = decimalPart !== undefined ? `${integer}.${decimalPart}` : integer
    return joined.replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1 ')
  }

  function moneyUnit(p = {}) {
    return moneyPrefs(p).currency === 'btc' ? t('bitcoin.btc') : t('bitcoin.sats')
  }

  // Account header: 6xl until the balance is over 1 BTC or the padded string no longer fits.
  function moneySize(amount, big = '6xl', small = '4xl') {
    const n = Math.abs(Number(amount) || 0)
    return n > 1000000000 || moneyText(n).length >= 12 ? small : big
  }

  // Long padded strings ("0.00 021 000") shrink like the header and transaction cards.
  function moneyFit(text, size, fitMax) {
    if (!fitMax) return ''
    const base = SAT_SIZES[size] || 16
    const width = String(text).length * base * 0.56
    if (width <= fitMax) return ''
    const next = Math.max(base * 0.62, (fitMax / width) * base)
    return `font-size:${next.toFixed(1)}px`
  }

  // SSStyledSatText: leading zeros dimmed, digits spaced in threes, red/green for send/receive.
  function styledSat(p = {}) {
    const size = p.textSize || '3xl'
    const mask = p.privacyMode !== undefined ? p.privacyMode : isPrivacyOn()
    if (mask) {
      const noColor = p.noColor !== false
      const type = p.type || 'send'
      const tone = noColor ? '' : ` is-${type}`
      return `<span class="ss-text ss-sat s-${size}${p.weight ? ` w-${p.weight}` : ''}${tone}">${PRIVACY_MASK}</span>`
    }
    const { pad } = moneyPrefs(p)
    const spaced = moneyText(p.amount, p)
    const i = spaced.search(/[1-9]/) === -1 ? spaced.length : spaced.search(/[1-9]/)
    const lead = spaced.slice(0, i)
    const rest = spaced.slice(i)
    const noColor = p.noColor !== false
    const type = p.type || 'send'
    const tone = noColor ? '' : ` is-${type}`
    const style = [
      p.letterSpacing != null ? `letter-spacing:${p.letterSpacing}px` : '',
      moneyFit(spaced, size, p.fitMax)
    ].filter(Boolean).join(';')
    return `<span class="ss-text ss-sat s-${size}${p.weight ? ` w-${p.weight}` : ''}${tone}${pad && lead ? ' is-padded' : ''}"${style ? ` style="${style}"` : ''}>${
      type === 'send' && !noColor && p.showSign !== false ? '<span class="ss-sat-sign">-</span>' : ''
    }${lead ? `<span class="ss-sat-lead">${lead}</span>` : ''}${rest ? `<span class="ss-sat-main">${rest}</span>` : ''}</span>`
  }

  // SSAmountDisplay: amount + muted unit, masked in privacy mode. Returns inline siblings.
  function amountDisplay(p = {}) {
    const size = p.textSize || '3xl'
    const mask = p.privacyMode !== undefined ? p.privacyMode : isPrivacyOn()
    const value = mask ? `<span class="ss-text s-${size}">${PRIVACY_MASK}</span>` : styledSat({ ...p, textSize: size, privacyMode: false })
    return `${value}<span class="ss-text is-muted s-${p.unitSize || 'sm'}">${moneyUnit(p)}</span>`
  }

  // SSAddressDisplay: address in 4-char mono groups, copy on tap.
  function addressDisplay(p = {}) {
    const groups = (String(p.address).match(/.{1,4}/g) || []).map((g) => text({ type: 'mono', size: p.size || 'md', as: 'span' }, esc(g)))
    const body = `<div class="ss-address is-${p.variant || 'default'}">${groups.join('')}</div>`
    return p.copyToClipboard === false ? body : clipboardCopy({ text: p.address }, body)
  }

  // SSDetailsList: items are [header, text, options?].
  function detailsList(p = {}) {
    const width = `${Math.floor(100 / (p.columns || 1))}%`
    const items = (p.items || []).map(([header, value, o = {}]) => {
      const opt = { headerSize: 'sm', textSize: 'xs', uppercase: true, variant: 'sans-serif', ...p, ...o }
      const valid = value !== undefined && value !== ''
      const inner = vstack({ gap: opt.variant === 'mono' ? 'sm' : 'none' },
        text({ uppercase: opt.uppercase, color: 'muted', size: opt.headerSize }, esc(header)),
        hstack({ gap: 'xs', style: 'align-items:baseline' },
          text({ type: opt.variant === 'mono' ? 'mono' : undefined, size: opt.textSize }, valid ? esc(value) : '-'),
          valid && opt.unit ? text({ color: 'muted', size: opt.textSize }, esc(opt.unit)) : ''))
      return `<div style="width:${o.width || width}">${opt.copyToClipboard && valid ? clipboardCopy({ text: value }, inner) : inner}</div>`
    })
    return `<div class="ss-details" style="row-gap:${p.gap ?? 8}px">${items.join('')}</div>`
  }

  // SSActionButton: bare 62px pressable row (used for account action bars).
  function actionButton(p = {}, ...children) {
    return `<button type="button" class="${cls('ss-action-button', p.className)}"${attrs(p)}>${kids(children)}</button>`
  }

  // SSQRCode: deterministic fake QR (no real encoding — prototype only).
  function qr(p = {}) {
    const n = 29
    const cells = new Array(n * n).fill(0)
    const reserved = new Array(n * n).fill(false)
    const finder = (x, y) => {
      for (let r = -1; r < 8; r++)
        for (let c = -1; c < 8; c++) {
          const X = x + c, Y = y + r
          if (X < 0 || Y < 0 || X >= n || Y >= n) continue
          const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6
          const on = inside && (r === 0 || c === 0 || r === 6 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
          cells[Y * n + X] = on ? 1 : 0
          reserved[Y * n + X] = true
        }
    }
    finder(0, 0); finder(n - 7, 0); finder(0, n - 7)
    let h = 2166136261
    for (const ch of String(p.value)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
    for (let i = 0; i < cells.length; i++) {
      if (reserved[i]) continue
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0
      cells[i] = (h >>> 24) & 1
    }
    const rects = cells.map((on, i) => (on ? `<rect x="${i % n}" y="${Math.floor(i / n)}" width="1.02" height="1.02"/>` : '')).join('')
    const size = p.size || 220
    return `<div class="ss-qr" style="width:${size}px;height:${size}px"><svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code">${rects}</svg></div>`
  }

  // SSShareableQR: QR + optional children + share button.
  function shareableQR(p = {}, ...children) {
    return vstack({ itemsCenter: true, gap: 'md' }, qr(p), kids(children),
      p.hideShareButton ? '' : button({ label: t('common.share'), variant: 'outline', data: { 'ss-copy': p.value } }))
  }

  // SSAmountInput: ghost number (tap to edit), fiat toggle, min/max row and slider.
  function amountInput(p = {}) {
    const min = p.min ?? 546
    const max = p.max ?? 100000
    const v = Math.min(max, Math.max(min, p.value ?? min))
    return `<div class="ss-amount-input" data-ss-amount data-min="${min}" data-max="${max}" data-remaining="${p.remainingSats ?? ''}">
      <label class="ss-ghost-input"><span class="ss-ghost-value">${hstack({ gap: 'xs', style: 'align-items:baseline;justify-content:center' },
        text({ size: '5xl', weight: 'light', as: 'span', className: 'ss-amount-value' }, fmt(v)),
        text({ color: 'muted', size: 'lg', as: 'span', className: 'ss-amount-unit' }, t('bitcoin.sats')))}</span>
        <input class="ss-ghost-field" inputmode="numeric" value="${v}" hidden></label>
      ${hstack({ gap: 'xs', style: 'justify-content:center' }, text({ color: 'muted', size: 'lg', className: 'ss-amount-fiat is-switchable' }, `${fmt(satsToFiat(v), 2, true)} ${price.fiat}`))}
      ${hstack({ justifyBetween: true },
        hstack({ gap: 'xs' }, text({}, String(min)), text({ color: 'muted' }, t('bitcoin.sats'))),
        p.remainingSats !== undefined ? text({ color: 'muted', className: 'ss-amount-remaining' }, `${t('common.remaining')} ${fmt(p.remainingSats - v)} ${t('bitcoin.sats')}`) : '',
        hstack({ gap: 'xs' }, text({}, String(max)), text({ color: 'muted' }, t('bitcoin.sats'))))}
      <input type="range" class="ss-slider" min="${min}" max="${max}" step="1" value="${v}" style="--fill:${((v - min) / (max - min || 1)) * 100}%">
    </div>`
  }

  function syncAmount(root, sats, fromSlider) {
    const min = +root.dataset.min, max = +root.dataset.max
    sats = Math.min(max, Math.max(min, Math.round(sats) || min))
    root.querySelector('.ss-amount-value').textContent = fmt(sats)
    root.querySelector('.ss-ghost-field').value = sats
    if (!fromSlider) root.querySelector('.ss-slider').value = sats
    root.querySelector('.ss-slider').style.setProperty('--fill', `${((sats - min) / (max - min || 1)) * 100}%`)
    const fiat = root.querySelector('.ss-amount-fiat')
    if (!root.classList.contains('is-fiat')) fiat.textContent = `${fmt(satsToFiat(sats), 2, true)} ${price.fiat}`
    else fiat.textContent = `${fmt(sats)} ${t('bitcoin.sats')}`
    const rem = root.querySelector('.ss-amount-remaining')
    if (rem) rem.textContent = `${t('common.remaining')} ${fmt(+root.dataset.remaining - sats)} ${t('bitcoin.sats')}`
    root.dataset.value = sats
    root.dispatchEvent(new CustomEvent('ss-change', { bubbles: true, detail: { sats } }))
  }

  document.addEventListener('input', (e) => {
    const root = e.target.closest('[data-ss-amount]')
    if (root && e.target.matches('.ss-slider')) syncAmount(root, +e.target.value, true)
  })
  document.addEventListener('click', (e) => {
    const root = e.target.closest('[data-ss-amount]')
    if (!root) return
    if (e.target.closest('.ss-ghost-value')) {
      const field = root.querySelector('.ss-ghost-field')
      root.querySelector('.ss-ghost-value').hidden = true
      field.hidden = false
      field.focus()
      field.select()
    }
    if (e.target.closest('.ss-amount-fiat')) {
      root.classList.toggle('is-fiat')
      syncAmount(root, +root.querySelector('.ss-ghost-field').value)
    }
  })
  document.addEventListener('focusout', (e) => {
    const root = e.target.closest?.('[data-ss-amount]')
    if (!root || !e.target.matches('.ss-ghost-field')) return
    syncAmount(root, +e.target.value)
    e.target.hidden = true
    root.querySelector('.ss-ghost-value').hidden = false
  })

  // --- sign / broadcast (batch 3) ---

  // SSLoader: two dots orbiting with a depth scale. One rAF loop drives every loader on the page.
  function orbitLoader(p = {}) {
    const size = p.size || 80
    return `<span class="ss-orbit" style="width:${size}px;height:${size}px" role="status" aria-label="Loading"><svg viewBox="0 0 120 60" width="${size}" height="${size}" preserveAspectRatio="xMidYMid"><circle cx="82" cy="30" r="12"/><circle cx="38" cy="30" r="12"/></svg></span>`
  }
  ;(function orbit() {
    const a = ((performance.now() % 1500) / 1500) * 2 * Math.PI
    document.querySelectorAll('.ss-orbit svg').forEach((svg) => {
      const [c1, c2] = svg.children
      for (const [c, o] of [[c1, a], [c2, a + Math.PI]]) {
        c.setAttribute('cx', 60 + 22 * Math.cos(o))
        c.setAttribute('cy', 30 - 22 * Math.sin(o))
        c.setAttribute('r', 12 * (1 - 0.85 * Math.sin(o)))
      }
    })
    requestAnimationFrame(orbit)
  })()

  // SSSuccessCheckAnimation: pulse rings, glowing disc, check drawn in. Simplified from the
  // reanimated version (same geometry, timings and colours).
  let successId = 0
  function successCheck(p = {}) {
    const size = p.size || 159
    const id = `ss-success-${++successId}`
    // SSIconSuccess outline: signed, not yet broadcast. Ring and check, no filled disc.
    if (p.variant === 'outline') {
      return `<span class="ss-success is-outline" style="width:${size}px;height:${size}px">
        <svg viewBox="-22 -22 204 204" width="${size}" height="${size}" fill="none">
          <defs>
            <radialGradient id="${id}-rim" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="48%" stop-color="#fff" stop-opacity="0"/>
              <stop offset="72%" stop-color="#fff" stop-opacity="0.05"/><stop offset="88%" stop-color="#fff" stop-opacity="0.11"/>
              <stop offset="100%" stop-color="#fff" stop-opacity="0.15"/>
            </radialGradient>
            <radialGradient id="${id}-center" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#fff" stop-opacity="0.14"/><stop offset="38%" stop-color="#fff" stop-opacity="0.05"/>
              <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <circle cx="80" cy="80" r="70" fill="url(#${id}-rim)"/>
          <circle cx="80" cy="80" r="70" fill="url(#${id}-center)"/>
          <circle cx="80" cy="80" r="72" fill="none" stroke="#fff" stroke-opacity="0.52" stroke-width="1.2"/>
          <path d="M44 81 L69 106 L116 52" stroke="#fff" stroke-opacity="0.52" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>
        </svg></span>`
    }
    return `<span class="ss-success${p.static ? ' is-static' : ''}" style="width:${size}px;height:${size}px">
      <i class="ss-success-ring"></i><i class="ss-success-ring is-late"></i>
      <svg viewBox="-44 -44 248 248" width="${size}" height="${size}" fill="none">
        <defs>
          <radialGradient id="${id}-halo" cx="80" cy="80" r="152" gradientUnits="userSpaceOnUse">
            <stop offset="48%" stop-color="#fff" stop-opacity="0"/><stop offset="62%" stop-color="#fff" stop-opacity="0.045"/>
            <stop offset="74%" stop-color="#fff" stop-opacity="0.075"/><stop offset="84%" stop-color="#fff" stop-opacity="0.09"/>
            <stop offset="93%" stop-color="#fff" stop-opacity="0.065"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="${id}-disc" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fff"/><stop offset="48%" stop-color="#fff" stop-opacity="0.95"/><stop offset="100%" stop-color="#fff" stop-opacity="0.84"/>
          </radialGradient>
        </defs>
        <circle class="ss-success-halo" cx="80" cy="80" r="111" fill="url(#${id}-halo)"/>
        <g transform="translate(80 80) scale(1.222) translate(-80 -80)">
          <circle cx="80" cy="80" r="72" fill="url(#${id}-disc)"/>
          <circle cx="80" cy="80" r="72" stroke="var(--gray-50)" stroke-width="1.2"/>
          <path class="ss-success-check" d="M44 81 L69 106 L116 52" stroke="var(--gray-200)" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      </svg></span>`
  }

  // SSTransactionIdFormatted: 64-hex txid as byte pairs, alternating white/gray every 2 bytes.
  function txid(p = {}) {
    const v = String(p.value || '').replace(/\s+/g, '')
    if (!/^[0-9a-fA-F]{64}$/.test(v)) return text({ size: p.size || 'lg', style: 'letter-spacing:0.5px' }, esc(v))
    const bytes = v.match(/../g)
    return `<div class="ss-txid s-${p.size || 'lg'}">${bytes.map((b, i) => `<span${Math.floor(i / 2) % 2 ? ' class="is-dim"' : ''}>${b}</span>`).join('')}</div>`
  }

  // Shorten like utils formatAddress: first 8 … last 8.
  const shortId = (v, n = 8) => (v.length > n * 2 + 3 ? `${v.slice(0, n)}...${v.slice(-n)}` : v)

  // --- send builder (batch 4) ---

  // SSBottomSheet: slides up over the screen, 50% snap by default, tap the scrim or a
  // [data-ss-close] to dismiss. Open with ss.open(id).
  function bottomSheet(p = {}, ...children) {
    return `<div class="ss-sheet" id="${esc(p.id)}" hidden><div class="ss-sheet-scrim" data-ss-close></div><div class="ss-sheet-panel${
      p.paddingX === false ? ' is-flush' : ''
    }" style="height:${p.height || '50%'}">${vstack({}, text({ uppercase: true, center: true }, esc(p.title)), kids(children))}</div></div>`
  }

  // SSFeeInput: ghost sat/vB value, min/fee/blocks/max row, slider. Fires ss-change with { rate }.
  function feeInput(p = {}) {
    const max = p.max || 100
    const min = p.min || 1
    const v = Math.max(min, p.value || min)
    const vb = p.vbytes || 0
    return `<div class="ss-fee-input" data-ss-fee data-min="${min}" data-max="${max}" data-vbytes="${vb}">
      <label class="ss-ghost-input"><span class="ss-ghost-value">${hstack({ gap: 'xs', style: 'align-items:baseline;justify-content:center' },
        text({ size: '5xl', weight: 'light', as: 'span', className: 'ss-fee-value' }, fmt(v, 2)),
        text({ color: 'muted', size: 'lg', as: 'span' }, t('bitcoin.satVb')))}</span>
        <input class="ss-ghost-field" inputmode="decimal" value="${v}" hidden></label>
      ${hstack({ justifyBetween: true },
        hstack({ gap: 'xs' }, text({}, String(min)), text({ color: 'muted' }, t('bitcoin.sat'))),
        hstack({ gap: 'md' },
          hstack({ gap: 'xxs' }, text({ className: 'ss-fee-sats' }, String(Math.trunc(vb * v))), text({ color: 'muted' }, t('bitcoin.sats'))),
          hstack({ gap: 'xxs' }, text({ className: 'ss-fee-fiat' }, fmt(satsToFiat(Math.trunc(vb * v)), 2, true)), text({ color: 'muted' }, price.fiat))),
        hstack({ gap: 'xs' }, text({}, String(max)), text({ color: 'muted' }, t('bitcoin.satVb'))))}
      <input type="range" class="ss-slider" min="${min}" max="${max}" step="0.1" value="${v}" style="--fill:${((v - min) / (max - min)) * 100}%">
    </div>`
  }

  function syncFee(root, rate, fromSlider) {
    const max = +root.dataset.max
    const min = +(root.dataset.min || 1)
    rate = Math.min(max, Math.max(min, Math.round((+rate || min) * 10) / 10))
    const vb = +root.dataset.vbytes
    root.querySelector('.ss-fee-value').textContent = fmt(rate, 2)
    root.querySelector('.ss-ghost-field').value = rate
    const slider = root.querySelector('.ss-slider')
    if (!fromSlider) slider.value = rate
    slider.style.setProperty('--fill', `${((rate - min) / (max - min)) * 100}%`)
    root.querySelector('.ss-fee-sats').textContent = Math.trunc(vb * rate)
    root.querySelector('.ss-fee-fiat').textContent = fmt(satsToFiat(Math.trunc(vb * rate)), 2, true)
    root.dataset.value = rate
    root.dispatchEvent(new CustomEvent('ss-change', { bubbles: true, detail: { rate } }))
  }

  document.addEventListener('input', (e) => {
    const root = e.target.closest('[data-ss-fee]')
    if (root && e.target.matches('.ss-slider')) syncFee(root, +e.target.value, true)
  })
  document.addEventListener('click', (e) => {
    const root = e.target.closest('[data-ss-fee]')
    if (root && e.target.closest('.ss-ghost-value')) {
      const field = root.querySelector('.ss-ghost-field')
      root.querySelector('.ss-ghost-value').hidden = true
      field.hidden = false
      field.focus()
      field.select()
    }
    const close = e.target.closest('.ss-sheet [data-ss-close]')
    if (close) close.closest('.ss-sheet').setAttribute('hidden', '')
  })
  document.addEventListener('focusout', (e) => {
    const root = e.target.closest?.('[data-ss-fee]')
    if (!root || !e.target.matches('.ss-ghost-field')) return
    syncFee(root, +e.target.value)
    e.target.hidden = true
    root.querySelector('.ss-ghost-value').hidden = false
  })

  // SSSettingsCards — components/SSSettingsCard.tsx: icon, title, description, chevron.
  function settingsCard(p = {}) {
    return `<button type="button" class="ss-settings-card"${attrs(p)}>${hstack({ justifyBetween: true },
      hstack({ style: 'align-items:center;width:94%' },
        p.icon || '',
        vstack({ gap: 'none', style: 'flex-shrink:1' }, text({ size: 'lg' }, esc(p.title)), text({ color: 'muted' }, esc(p.description)))),
      icon('chevronRight', { width: 6, height: 11.6 }))}</button>`
  }

  // SSDashboard* — components/dashboard/* (SSDashboardCard + SSDashboardLitEdges + dashboardLight.ts)
  const DASH_TONE = { default: 1, elevated: 1.2, accent: 1.35, warning: 1.9 }
  const DASH_DEPTH_FALLOFF = 0.55

  function dashboardCard(p = {}, ...children) {
    const tag = p.go || p.clickable ? 'button' : 'div'
    const typeAttr = tag === 'button' ? ' type="button"' : ''
    const edges = '<span class="ss-dash-edges" aria-hidden="true"><i class="t"></i><i class="l"></i><i class="r"></i><i class="b"></i></span>'
    return `<${tag}${typeAttr} class="${cls('ss-dash-card', p.tone && `t-${p.tone}`, p.className)}" data-dash-tone="${esc(p.tone || 'default')}"${attrs(p)}>${edges}${kids(children)}</${tag}>`
  }

  function syncDashboardLight(root = document) {
    root.querySelectorAll('.ss-dash-grid').forEach((grid) => {
      const gw = grid.offsetWidth
      const gh = grid.offsetHeight
      if (!gw || !gh) return
      const gRect = grid.getBoundingClientRect()
      const sx = gRect.width ? gw / gRect.width : 1
      const sy = gRect.height ? gh / gRect.height : 1
      grid.querySelectorAll('.ss-dash-card').forEach((card) => {
        if (!card.offsetWidth || !card.offsetHeight) return
        const r = card.getBoundingClientRect()
        const x = (r.left - gRect.left) * sx
        const y = (r.top - gRect.top) * sy
        const depth = Math.min(1, Math.max(0, y / gh))
        const scale = 1 - depth * DASH_DEPTH_FALLOFF
        const tone = DASH_TONE[card.dataset.dashTone] || 1
        card.style.setProperty('--fw', `${gw.toFixed(1)}px`)
        card.style.setProperty('--fh', `${gh.toFixed(1)}px`)
        card.style.setProperty('--fx', `${(-x).toFixed(1)}px`)
        card.style.setProperty('--fy', `${(-y).toFixed(1)}px`)
        card.style.setProperty('--top-light', (tone * scale).toFixed(3))
      })
    })
  }

  if (typeof MutationObserver !== 'undefined') {
    let lightRaf = 0
    const queueLight = () => {
      if (lightRaf) return
      lightRaf = requestAnimationFrame(() => {
        lightRaf = 0
        syncDashboardLight()
      })
    }
    new MutationObserver(queueLight).observe(document.documentElement, { childList: true, subtree: true })
    window.addEventListener('resize', queueLight)
    window.addEventListener('load', queueLight)
  }

  function dashboardHeader(p = {}) {
    const trailing =
      p.trailing == null || p.trailing === ''
        ? ''
        : typeof p.trailing === 'string' && !p.trailing.trim().startsWith('<')
          ? `<span class="ss-dash-header-trailing">${dashboardMeta({ tone: 'faint' }, p.trailing)}</span>`
          : `<span class="ss-dash-header-trailing">${p.trailing}</span>`
    return `<div class="ss-dash-header"><div class="ss-dash-header-left">${p.icon ? `<span class="ss-dash-header-icon">${p.icon}</span>` : ''}<p class="ss-dash-kicker">${esc(p.label)}</p></div>${trailing}</div>`
  }

  function dashboardAmount(p = {}) {
    const variant = p.variant || 'primary'
    return `<p class="${cls('ss-dash-amount', `v-${variant}`, p.attention && 'is-attention', p.className)}"><span>${esc(p.value)}</span>${p.unit ? `<span class="ss-dash-amount-unit">${esc(p.unit)}</span>` : ''}</p>`
  }

  function dashboardMeta(p = {}, ...children) {
    if (typeof p === 'string') return dashboardMeta({}, p)
    return `<p class="${cls(
      'ss-dash-meta',
      p.tone === 'faint' && 'is-faint',
      p.tone === 'secondary' && 'is-secondary',
      p.tone === 'primary' && 'is-primary',
      p.tone === 'attention' && 'is-attention',
      p.mono && 'is-mono',
      p.ellipsis && 'is-ellipsis',
      p.className
    )}"${attrs(p)}>${children.length ? kids(children) : esc(p.text)}</p>`
  }

  function dashboardChip(p = {}, ...children) {
    const tag = p.go || p.clickable ? 'button' : 'span'
    const typeAttr = tag === 'button' ? ' type="button"' : ''
    return `<${tag}${typeAttr} class="${cls('ss-dash-chip', p.solid && 'is-solid', p.active && 'is-active', p.className)}"${attrs(p)}>${kids(children)}</${tag}>`
  }

  function dashboardStat(p = {}) {
    return `<div class="ss-dash-stat">${dashboardAmount({ value: p.value, unit: p.unit, variant: p.variant || 'stat', attention: p.attention })}<div class="ss-dash-stat-footer"><p class="ss-dash-kicker">${esc(p.label)}</p>${p.caption || p.meta ? dashboardMeta({ tone: 'faint' }, p.caption || p.meta) : ''}</div></div>`
  }

  const DASH_BAR_SHADES = ['var(--white)', 'var(--gray-200)', 'var(--gray-400)', 'var(--gray-600)']

  function dashboardBar(p = {}) {
    const h = p.height ?? 4
    if (Array.isArray(p.segments)) {
      const positive = p.segments.filter((s) => s && s.value > 0)
      const total = positive.reduce((sum, s) => sum + s.value, 0)
      if (total <= 0) return `<div class="ss-dash-bar-track" style="height:${h}px"></div>`
      return `<div class="ss-dash-bar-segments" style="height:${h}px">${positive
        .map((s, i) => `<span class="ss-dash-bar-seg" style="flex:${s.value};background:${s.color || DASH_BAR_SHADES[i % DASH_BAR_SHADES.length]}"></span>`)
        .join('')}</div>`
    }
    const pct = p.progress == null ? 0 : Math.round(Math.min(1, Math.max(0, p.progress)) * 100)
    const fill = p.fillColor || 'var(--gray-200)'
    return `<div class="ss-dash-bar-track" style="height:${h}px">${pct > 0 ? `<span class="ss-dash-bar-fill" style="width:${pct}%;background:${fill}"></span>` : ''}</div>`
  }

  function dashboardQuickActions(p = {}) {
    const actions = p.actions || []
    return `<div class="ss-dash-qa">
      <p class="ss-dash-kicker">${esc(p.title || 'Quick actions')}</p>
      <div class="ss-dash-qa-row">
        ${actions
          .map((a) => {
            const isPrimary = a.primary === true
            return `<button type="button" class="${cls('ss-dash-chip', 'ss-dash-qa-tile', isPrimary && 'is-solid')}"${attrs({ go: a.go, id: a.id, data: a.data, aria: { label: a.label } })}>
              <span class="ss-dash-qa-icon">${a.icon || ''}</span>
              <span class="ss-dash-qa-label">${esc(a.label)}</span>
            </button>`
          })
          .join('')}
      </div>
    </div>`
  }

  function dashboardPriceChart(p = {}) {
    const chart = p.chart || { source: 'none', points: [] }
    const privacyMode = Boolean(p.privacyMode)
    const w = 300
    const h = 76
    const padY = 8
    const pts = chart.points || []
    const hasSeries = chart.source !== 'none' && pts.length >= 2

    if (!hasSeries) {
      return `<div class="ss-dash-chart-empty">
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="var(--gray-700)" stroke-dasharray="4,4" stroke-width="1" />
        </svg>
        <div class="ss-dash-chart-empty-overlay">
          <span class="ss-dash-chart-empty-title">No price history available</span>
          ${dashboardMeta({ tone: 'faint' }, 'Enable price fetching or sync historical rates')}
        </div>
      </div>`
    }

    const prices = pts.map((pt) => pt.price)
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    const span = max - min
    const usable = h - padY * 2
    const coords = pts.map((pt, idx) => {
      const x = pts.length > 1 ? (idx / (pts.length - 1)) * w : w / 2
      const norm = span > 0 ? (pt.price - min) / span : 0.5
      const y = padY + (1 - norm) * usable
      return { x, y }
    })
    const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
    const first = coords[0]
    const last = coords[coords.length - 1]
    const areaPath = `${linePath} L${last.x.toFixed(1)},${h} L${first.x.toFixed(1)},${h} Z`
    const change = chart.periodChangePercent
    const isPos = (change ?? 0) >= 0
    const changeText = privacyMode ? PRIVACY_MASK : change == null ? '' : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`
    const fmtVal = (v) => (privacyMode ? PRIVACY_MASK : Math.round(v).toLocaleString('en-US'))
    const gradId = `ssPriceChartFill-${Math.round(min)}-${pts.length}`

    return `<div class="ss-dash-chart">
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-label="Price history chart">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1="${padY}" x2="${w}" y2="${padY}" stroke="rgba(255,255,255,0.06)" stroke-width="1" />
        <line x1="0" y1="${h - padY}" x2="${w}" y2="${h - padY}" stroke="rgba(255,255,255,0.06)" stroke-width="1" />
        <path d="${areaPath}" fill="url(#${gradId})" />
        <path d="${linePath}" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="1.5" stroke-linejoin="round" />
        <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2.5" fill="rgba(255,255,255,0.92)" />
      </svg>
      <div class="ss-dash-chart-footer">
        ${dashboardMeta({ tone: 'faint', mono: true }, `${fmtVal(min)} – ${fmtVal(max)}`)}
        ${changeText ? `<span class="ss-dash-chart-change${privacyMode ? ' is-faint' : isPos ? ' is-up' : ' is-down'}">${esc(changeText)} (${chart.periodDays || 30}d)</span>` : ''}
      </div>
    </div>`
  }

  function brantaPayee(p = {}) {
    return `<div class="ss-branta-payee"${attrs(p)}>${vstack({ gap: 'xxs' },
      text({ size: 'sm', weight: 'medium' }, esc(p.name || 'Verified payee')),
      text({ size: 'xs', color: 'muted' }, esc(p.detail || 'Checked via Branta')))}<span class="ss-branta-badge">${esc(p.status || 'Verified')}</span></div>`
  }

  const TX_FONT_SIZES = { xxs: 10, xs: 12, sm: 14, md: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 28, '4xl': 34 }

  function txTypeIcon(p = {}) {
    const dir = p.type === 'send' ? 'out' : 'in'
    const textSize = p.textSize || (p.compact ? 'xl' : '4xl')
    const px = p.size ?? Math.round((TX_FONT_SIZES[textSize] || 20) * 0.72)
    const iconName = p.lightning
      ? dir === 'in'
        ? 'incomingLightning'
        : 'outgoingLightning'
      : dir === 'in'
        ? 'incoming'
        : 'outgoing'
    let svg = (typeof ssIcons !== 'undefined' && ssIcons[iconName]) || ''
    if (p.lightning && svg) {
      svg = svg.replace(/stroke="#(?:a7ffaf|ff7171|ffeb3b)"/gi, 'stroke="currentColor"')
    }
    return `<span class="${cls('ss-tx-type-icon', p.neutral ? 'is-neutral' : `is-${dir}`, p.className)}" style="width:${px}px;height:${px}px" aria-hidden="true">${svg}</span>`
  }

  function receiveShareCard(p = {}) {
    return `<div class="ss-receive-card"${attrs(p)}>${qr({ value: p.address, size: p.size || 200 })}${p.label ? text({ size: 'md', weight: 'medium', center: true }, esc(p.label)) : ''}${p.amount ? text({ size: 'sm', color: 'muted', center: true }, esc(p.amount)) : ''}${p.payjoin ? dashboardChip({}, 'Payjoin enabled') : ''}</div>`
  }

  function tzProject(lat, lon, proj) {
    const degPerRad = 180 / Math.PI
    const westEdge = -proj.lon0X / proj.pxPerDegree
    const wrapped = lon < westEdge ? lon + 360 : lon
    const radius = proj.pxPerDegree * degPerRad
    const millerY = 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.8 * (lat / degPerRad)) / 2))
    return {
      x: proj.lon0X + wrapped * proj.pxPerDegree,
      y: proj.equatorY - radius * millerY
    }
  }

  function tzNightPath(date, size, proj) {
    const degPerRad = 180 / Math.PI
    const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1)
    const dayOfYear = (date.getTime() - startOfYear) / 86400000
    const rawDecl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10))
    const decl = Math.abs(rawDecl) < 0.1 ? Math.sign(rawDecl || 1) * 0.1 : rawDecl
    const utcHours = (date.getTime() / 1000 / 3600) % 24
    const subsolarLon = -15 * (utcHours - 12)
    const westEdge = -proj.lon0X / proj.pxPerDegree
    const pts = []
    for (let i = 0; i <= 180; i++) {
      const lon = westEdge + i * 2
      const lat = degPerRad * Math.atan(-Math.cos((lon - subsolarLon) / degPerRad) / Math.tan(decl / degPerRad))
      const x = proj.lon0X + lon * proj.pxPerDegree
      const y = tzProject(lat, 0, proj).y
      pts.push(`${x.toFixed(1)} ${Math.min(size.height, Math.max(0, y)).toFixed(1)}`)
    }
    const closingY = decl > 0 ? size.height : 0
    return `M0 ${closingY}L${pts.join('L')}L${size.width} ${closingY}Z`
  }

  function timeZoneMap(p = {}) {
    const data = typeof ssTimeZoneData !== 'undefined' ? ssTimeZoneData : null
    if (!data) {
      return `<div class="ss-tz-map"${attrs(p)}></div>`
    }
    const { size, projection, oceanBands, land, dateLine } = data
    const target = p.target instanceof Date ? p.target : new Date()
    const homeOffset = p.homeOffsetMinutes !== undefined ? p.homeOffsetMinutes : 0
    const highlighted = new Set(p.highlightedOffsetsMinutes || [homeOffset, -300, 540])
    const fillFor = (offset, kind) => {
      if (offset === homeOffset) return `var(--time-zone-map-${kind}-home)`
      if (highlighted.has(offset)) return `var(--time-zone-map-${kind}-highlight)`
      const tone = Math.abs(Math.floor(offset / 60)) % 2
      return `var(--time-zone-map-${kind}-tones-${tone})`
    }
    const oceansSvg = oceanBands
      .map((b) => (b.d ? `<path d="${b.d}" fill="${fillFor(b.offsetMinutes, 'ocean')}" />` : ''))
      .join('')
    const landSvg = land
      .map((l) => (l.d ? `<path d="${l.d}" fill="${fillFor(l.offsetMinutes, 'land')}" />` : ''))
      .join('')
    const nightSvg = `<path d="${tzNightPath(target, size, projection)}" fill="var(--time-zone-map-night)" />`
    const dateLineSvg = `<path d="${dateLine}" fill="none" stroke="var(--gray-600)" stroke-width="0.8" />`
    const defaultMarkers = [
      { id: 'london', label: 'London', lat: 51.51, lon: -0.13, isHome: true },
      { id: 'new-york', label: 'New York', lat: 40.71, lon: -74.01, isHome: false },
      { id: 'tokyo', label: 'Tokyo', lat: 35.68, lon: 139.69, isHome: false }
    ]
    const markers = (p.markers || defaultMarkers)
      .map((m) => {
        const pt = tzProject(m.lat, m.lon, projection)
        const leftPct = (pt.x / size.width) * 100
        const topPct = (pt.y / size.height) * 100
        const flipLeft = pt.x / size.width > 0.7
        const dotSize = m.isHome ? 9 : 7
        return `<div class="ss-tz-marker" style="left:${leftPct.toFixed(3)}%;top:${topPct.toFixed(3)}%">` +
          `<span class="ss-tz-dot${m.isHome ? ' is-home' : ''}" style="width:${dotSize}px;height:${dotSize}px;margin-left:${-dotSize / 2}px;margin-top:${-dotSize / 2}px"></span>` +
          `<span class="ss-tz-label ${flipLeft ? 'is-left' : 'is-right'}${m.isHome ? ' is-home' : ''}">${esc(m.label)}</span>` +
          `</div>`
      })
      .join('')
    return `<div class="ss-tz-map" style="aspect-ratio:${size.width} / ${size.height}"${attrs(p)}>` +
      `<svg viewBox="0 0 ${size.width} ${size.height}" width="100%" height="100%" aria-label="Time zone map">${oceansSvg}${landSvg}${nightSvg}${dateLineSvg}</svg>` +
      `${markers}</div>`
  }

  return {
    dashboardCard, syncDashboardLight, dashboardHeader, dashboardAmount, dashboardMeta, dashboardChip, dashboardStat,
    dashboardBar, dashboardQuickActions, dashboardPriceChart,
    brantaPayee, txTypeIcon, receiveShareCard, timeZoneMap,
    settingsCard, bottomSheet, feeInput, orbitLoader, successCheck, txid, shortId, price, PRIVACY_MASK, isPrivacyOn, maskIfPrivate, moneyText, moneyUnit, moneySize, styledSat, amountDisplay, addressDisplay, detailsList, actionButton, qr, shareableQR, amountInput, esc, icon, text, button, iconButton, vstack, hstack, mainLayout, textInput, checkbox, radio, separator, form, loader, modal, clipboardCopy, toast, open, close
  }
})()
