import test from 'node:test'
import assert from 'node:assert/strict'
import { parseExpiry, remainingValue } from '../src/utils/billing.js'
import { appendProbes, probeTime } from '../src/utils/probes.js'

test('date-only expiry is local midnight and explicit offsets are preserved', () => {
  assert.equal(parseExpiry('2027-01-23').ms, new Date(2027, 0, 23).getTime())
  assert.equal(parseExpiry('2027-01-23T00:00:00+08:00').ms, Date.parse('2027-01-22T16:00:00Z'))
  for (const value of [null, '', 'invalid', '2027-02-29']) assert.equal(parseExpiry(value), null)
})

test('calendar billing counts complete periods, leap years and partial months', () => {
  const remaining = (cycle, end, now) => remainingValue(30, cycle, parseExpiry(end), parseExpiry(now).ms)
  assert.equal(remaining('month', '2027-03-31', '2027-01-31'), 60)
  assert.equal(remaining('month', '2027-03-31', '2027-02-28'), 30)
  assert.equal(remaining('month', '2028-03-31', '2028-02-29'), 30)
  assert.equal(remaining('year', '2028-02-29', '2027-02-28'), 30)
  assert.equal(remaining('month', '2027-03-01T00:00:00+08:00', '2027-02-15T00:00:00+08:00'), 15)
  assert.equal(remaining('thirty_days', '2027-03-01T00:00:00Z', '2027-02-15T00:00:00Z'), 14)
  assert.equal(remaining('quarter', '2027-04-01', '2027-04-01'), 0)
  assert.equal(remaining('day', '2027-01-01', '2027-01-02'), 0)
  assert.equal(remaining('unknown', '2027-01-02', '2027-01-01'), null)
})

test('probe timestamps merge in order, preserving zeroes, timeouts and missing series', () => {
  const ts = 1_800_000_000_000
  const server = { ping: [{ ts: ts / 1000, ct: 10 }], loss: [] }
  appendProbes(server, [
    { last_updated: ts + 1000, ping_ct: null, loss_ct: 0 },
    { last_updated: ts, ping_cu: 12 },
    { last_updated: ts + 1000, loss_cu: false },
    { last_updated: ts + 2000, cpu: 37 },
  ])
  assert.deepEqual(server.ping, [{ ts, ct: 10, cu: 12 }, { ts: ts + 1000, ct: null }])
  assert.deepEqual(server.loss, [{ ts: ts + 1000, ct: 0, cu: false }])
  assert.equal(probeTime({ timestamp: ts / 1000 }), ts)
  appendProbes(server, Array.from({ length: 151 }, (_, i) => ({ last_updated: ts + i * 1000, ping_ct: i })))
  assert.equal(server.ping.length, 120)
  appendProbes(server, [{ last_updated: ts + 500_000, ping_ct: 55 }])
  assert.deepEqual(server.ping, [{ ts: ts + 500_000, ct: 55 }])
})
