import assert from 'node:assert/strict'
import test from 'node:test'

import {
  classifyAppleSilicon,
  parseAdbDevices,
  parseMemTotalGb
} from './diagnostics.mjs'

test('classifyAppleSilicon distinguishes M1 Max 64GB vs Mac Mini M2 16GB', () => {
  const max = classifyAppleSilicon({ chip: 'Apple M1 Max', totalRamGb: 64 })
  assert.equal(max.profile, 'm-max-studio')
  assert.ok(max.suitableFor.includes('mlx-lora-7b'))

  const mini16 = classifyAppleSilicon({ chip: 'Apple M2', totalRamGb: 16 })
  assert.equal(mini16.profile, 'm-base-16g')
  assert.ok(mini16.suitableFor.includes('mlx-qlora-1.5b'))

  const mini8 = classifyAppleSilicon({ chip: 'Apple M2', totalRamGb: 8 })
  assert.equal(mini8.profile, 'm-base-8g')
})

test('parseAdbDevices parses adb devices -l output', () => {
  const output = [
    'List of devices attached',
    '3A191FDH200012         device usb:1-1 product:shiba model:Pixel_8 device:shiba transport_id:1',
    'emulator-5554          unauthorized',
    ''
  ].join('\n')

  const devices = parseAdbDevices(output)
  assert.equal(devices.length, 2)
  assert.deepEqual(devices[0], {
    model: 'Pixel_8',
    serial: '3A191FDH200012',
    state: 'device'
  })
  assert.equal(devices[1].state, 'unauthorized')
})

test('parseMemTotalGb converts /proc/meminfo kB to GB', () => {
  assert.equal(parseMemTotalGb('MemTotal:        8053064 kB\n'), 7.7)
  assert.equal(parseMemTotalGb('nope'), null)
})
