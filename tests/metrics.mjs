import test from 'node:test'
import assert from 'node:assert/strict'
import { parseExpiry, remainingValue, expiryStage } from '../src/utils/billing.js'
import { sortCards, portraitIndex, shortOsName } from '../src/utils/servers.js'
import { PROBE_BAR_LIMIT, PROBE_BUCKET_MS, appendProbes, probeStatus, probeTime, probeTimeline } from '../src/utils/probes.js'

test('OS labels omit versions and codenames while preserving unknown systems', () => {
  for (const [raw, expected] of [
    ['Debian GNU/Linux 12 (bookworm)', 'Debian'],
    ['Debian GNU/Linux 13 (trixie)', 'Debian'],
    ['Alpine Linux v3.23', 'Alpine'],
    ['Ubuntu 24.04.2 LTS', 'Ubuntu'],
    ['Ubuntu 22.04', 'Ubuntu'],
    ['CentOS Stream 9', 'CentOS'],
    ['Fedora Linux 42 (Server Edition)', 'Fedora'],
    ['Rocky Linux 9.6 (Blue Onyx)', 'Rocky'],
    ['AlmaLinux 9.5 (Teal Serval)', 'AlmaLinux'],
    ['Red Hat Enterprise Linux 9.5 (Plow)', 'RHEL'],
    ['Oracle Linux Server 9.5', 'Oracle Linux'],
    ['Microsoft Windows Server 2012 R2 Standard', 'Windows'],
    ['Microsoft Windows 11 Pro', 'Windows'],
    ['Arch Linux', 'Arch'],
    ['自定义 2026 (Debian 12)', '自定义 2026 (Debian 12)'],
    [null, ''],
    ['  ', ''],
  ]) assert.equal(shortOsName(raw), expected)
})

test('expiry warning boundaries include exactly seven days and three days', () => {
  const day = 86400000
  assert.deepEqual([7 * day + 1, 7 * day, 3 * day + 1, 3 * day, 1, 0, -1].map(expiryStage),
    ['', 'warn', 'warn', 'hot', 'hot', 'expired', 'expired'])
})

test('sort uses percentages and valid samples, keeping ties stable and missing values last', () => {
  const site = { list: { sysConfig: { show_three_net_details: true } } }
  const cards = [
    { cpu: 18, ram_used: 500, ram_total: 1000, ping_ct: 50, ping_cu: 0, ping_bd: false },
    { cpu: null, ram_used: 25, ram_total: 100, ping_ct: null, ping: [{ ct: 2 }] },
    { cpu: 18, ram_used: 40, ram_total: 0, ping: [{ ct: 40 }, { ct: 8 }] },
    { cpu: 0, ram_used: 90, ram_total: 100, ping_ct: 1, sysConfig: { show_three_net_details: false } },
  ].map((s, i) => ({ site, s: { ...s, id: 'node-' + i }, i }))
  const order = (key, desc) => sortCards(cards, key, desc).map((card) => card.i)
  assert.deepEqual(order('cpu', true), [0, 2, 3, 1])
  assert.deepEqual(order('cpu', false), [3, 0, 2, 1])
  assert.deepEqual(order('ram', false), [1, 0, 3, 2])
  assert.deepEqual(order('latency', false), [2, 0, 1, 3])
  assert.deepEqual(order('default', false), [0, 1, 2, 3])
})

test('server IDs select every available avatar independently of list order', () => {
  const ids = Array.from({ length: 60 }, (_, i) => 'node-' + i)
  for (const count of [9, 24, 25]) {
    const indexes = ids.map((id) => portraitIndex(id, count))
    assert.equal(new Set(indexes).size, count)
    assert.ok(indexes.every((i) => Number.isInteger(i) && i >= 0 && i < count))
    assert.deepEqual(ids.toReversed().map((id) => portraitIndex(id, count)), indexes.toReversed())
  }
  assert.equal(portraitIndex(123, 25), portraitIndex('123', 25))
})

test('billing sort respects hidden fields and separates currencies', () => {
  const site = { list: { sysConfig: { show_price: true, show_expire: true } } }
  const cards = [
    { price: 3 }, { price: 5 }, { price: 4, currency: 'USD' },
    { price: 10, sysConfig: { show_price: false } },
    { price: 20, sysConfig: { show_expire: false }, expire_date: '2027-01-01' },
    { price: 30, expire_date: 'invalid' },
  ].map((s, i) => ({ i, site, s: { currency: 'CNY', expire_date: '2027-01-02', billing_cycle: 'day', ...s } }))
  const order = (key) => sortCards(cards, key, true, parseExpiry('2027-01-01').ms).map(({ i }) => i)
  assert.deepEqual(order('value'), [1, 0, 2, 3, 4, 5])
  assert.deepEqual(order('expiry'), [0, 1, 2, 3, 4, 5])
})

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

test('probe timestamps merge in order, compact older 5-minute buckets and drop beyond 100 minutes', () => {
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
  appendProbes(server, [{ last_updated: ts + PROBE_BUCKET_MS, ping_ct: 55 }])
  assert.equal(server.ping.length, 2)
  assert.equal(server.ping.at(-1).ct, 55)
  const farFuture = ts + (PROBE_BAR_LIMIT + 5) * PROBE_BUCKET_MS
  appendProbes(server, [{ last_updated: farFuture, ping_ct: 42 }])
  assert.deepEqual(server.ping, [{ ts: farFuture, ct: 42 }])
})

test('probe status and 5-minute dual-column timeline bucket ping and loss samples', () => {
  assert.equal(PROBE_BUCKET_MS, 5 * 60_000)
  assert.equal(probeStatus(37, 'ping'), 'operational')
  assert.equal(probeStatus(163, 'ping'), 'degraded')
  assert.equal(probeStatus(250, 'ping'), 'outage')
  assert.equal(probeStatus(null, 'ping'), 'outage')
  assert.equal(probeStatus(undefined, 'ping'), 'unknown')
  assert.equal(probeStatus(0, 'loss'), 'operational')
  assert.equal(probeStatus(2.5, 'loss'), 'degraded')
  assert.equal(probeStatus(10, 'loss'), 'outage')
  assert.equal(probeStatus(null, 'loss'), 'outage')

  const bucket = 1_800_000_000
  const data = probeTimeline(
    {
      ping: [
        { ts: bucket - 900, ct: null, cu: 37, cm: false },
        { ts: bucket - 600, ct: 160, cu: 40, cm: false },
        { ts: bucket - 540, ct: 166, cu: 44, cm: false },
        { ts: bucket, ct: null, cu: 310, cm: false },
      ],
      loss: [
        { ts: bucket - 900, ct: 0, cu: 0 },
        { ts: bucket - 600, ct: 2.5, cu: 12 },
      ],
    },
    [
      { id: 'ct', name: '电信' },
      { id: 'cu', name: '联通' },
      { id: 'cm', name: '移动' },
    ],
  )
  assert.equal(data.hasPing, true)
  assert.equal(data.hasLoss, true)
  assert.deepEqual(data.lines.map((l) => l.id), ['ct', 'cu'])
  assert.equal(data.lines[0].ping.samples.length, PROBE_BAR_LIMIT)
  assert.equal(data.lines[0].loss.samples.length, PROBE_BAR_LIMIT)
  // Last 4 buckets: -15m (outage), -10m (avg 163 -> degraded), -5m (gap -> unknown), 0m (outage)
  assert.deepEqual(
    data.lines[0].ping.samples.slice(-4).map((s) => s.status),
    ['outage', 'degraded', 'unknown', 'outage'],
  )
  assert.equal(data.lines[0].ping.samples.at(-3).value, 163)
  assert.deepEqual(
    data.lines[0].loss.samples.slice(-4).map((s) => s.status),
    ['operational', 'degraded', 'unknown', 'unknown'],
  )
  assert.equal(data.lines[0].loss.latest, 2.5)
  assert.equal(data.lines[1].ping.latest, 310)
  assert.equal(data.lines[1].ping.status, 'outage')
  assert.equal(data.lines[1].loss.status, 'outage')
})

test('6-minute backend cadence aligns all 20 bars without aliasing gaps and survives live updates', () => {
  const start = 1_798_553_325_646
  const rows = Array.from({ length: 20 }, (_, i) => ({
    ts: start + i * 360_018,
    ct: 100 + i,
    cu: 80 + i,
    cm: 60 + i,
  }))
  const server = {
    ping: rows,
    loss: rows.map(({ ts }) => ({ ts, ct: 0, cu: 0, cm: 0 })),
  }
  const nodes = [
    { id: 'ct', name: '电信' },
    { id: 'cu', name: '联通' },
    { id: 'cm', name: '移动' },
  ]
  const before = probeTimeline(server, nodes)
  assert.equal(before.bucketMs, 6 * 60_000)
  assert.equal(before.lines[0].ping.samples.filter((s) => s.status === 'unknown').length, 0)
  assert.equal(before.lines[0].loss.samples.filter((s) => s.status === 'unknown').length, 0)

  // Live WS push 3 seconds later stays in the latest 6-minute slot without dropping older slots
  appendProbes(server, [{ last_updated: rows.at(-1).ts + 3000, ping_ct: 150, loss_ct: 0 }])
  const after = probeTimeline(server, nodes)
  assert.equal(after.bucketMs, 6 * 60_000)
  assert.equal(after.lines[0].ping.samples.filter((s) => s.status === 'unknown').length, 0)
  assert.equal(after.lines[0].loss.samples.filter((s) => s.status === 'unknown').length, 0)
})
