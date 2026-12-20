import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

import { signalProcessGroup, stopProcessGroup } from './process-group.mjs'

test('signalProcessGroup targets negative pid and swallows ESRCH', () => {
  const calls = []
  const ok = signalProcessGroup(4242, 'SIGTERM', (pid, sig) => {
    calls.push([pid, sig])
  })
  assert.equal(ok, true)
  assert.deepEqual(calls, [[-4242, 'SIGTERM']])

  const missing = signalProcessGroup(4242, 'SIGTERM', () => {
    const err = new Error('gone')
    err.code = 'ESRCH'
    throw err
  })
  assert.equal(missing, false)
})

test('stopProcessGroup escalates to SIGKILL unless process closes first', () => {
  const proc = new EventEmitter()
  proc.pid = 9001
  const signals = []
  let scheduled = null
  let cleared = false

  stopProcessGroup(proc, {
    clearTimer: () => {
      cleared = true
    },
    kill: (pid, sig) => signals.push([pid, sig]),
    setTimer: (fn) => {
      scheduled = fn
      return {}
    }
  })

  assert.deepEqual(signals, [[-9001, 'SIGTERM']])
  proc.emit('close')
  assert.equal(cleared, true)

  // Calling scheduled callback directly verifies SIGKILL escalation
  scheduled()
  assert.deepEqual(signals, [
    [-9001, 'SIGTERM'],
    [-9001, 'SIGKILL']
  ])
})
