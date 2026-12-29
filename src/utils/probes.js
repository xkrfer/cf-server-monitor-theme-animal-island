const present = (x) => x !== false && x !== undefined
const valid = (x) => x != null && x !== false && Number.isFinite(Number(x))

export const PROBE_BAR_LIMIT = 20
export const PROBE_BUCKET_MS = 5 * 60_000

// Initial windows may use Unix seconds. Live samples and the chart cursor use milliseconds.
export function probeTime(row) {
  const ts = Number(row?.ts ?? row?.timestamp)
  return ts < 1e10 ? ts * 1000 : ts
}

export function probeBucket(ts, bucketMs = PROBE_BUCKET_MS) {
  return Math.floor(ts / bucketMs) * bucketMs
}

export function probeStatus(value, type) {
  if (value === null) return 'outage'
  if (!valid(value)) return 'unknown'
  const n = Number(value)
  if (type === 'loss') return n >= 10 ? 'outage' : n > 0 ? 'degraded' : 'operational'
  return n >= 250 ? 'outage' : n >= 120 ? 'degraded' : 'operational'
}

function summarizeBucket(values, type) {
  if (!values || !values.length) return { value: undefined, status: 'unknown' }
  const nums = []
  let timeouts = 0
  for (const v of values) {
    if (v === null) timeouts++
    else if (valid(v)) nums.push(Number(v))
  }
  if (nums.length) {
    const avg = +(nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)
    let status = probeStatus(avg, type)
    if (timeouts > 0 && status === 'operational') status = 'degraded'
    return { value: avg, status }
  }
  if (timeouts > 0) return { value: null, status: 'outage' }
  return { value: undefined, status: 'unknown' }
}

function latestReading(server, type, id) {
  const live = server?.[type + '_' + id]
  if (present(live)) return live
  if (!Array.isArray(server?.[type])) return undefined
  let bestTs = -Infinity
  let bestVal
  for (const row of server[type]) {
    if (!present(row?.[id])) continue
    const ts = probeTime(row)
    if (!Number.isFinite(ts) || ts <= 0) continue
    if (ts >= bestTs) {
      bestTs = ts
      bestVal = row[id]
    }
  }
  return bestVal
}

export function probeTimeline(server, probeNodes, limit = PROBE_BAR_LIMIT, bucketMs = PROBE_BUCKET_MS) {
  const buckets = { ping: new Map(), loss: new Map() }
  let maxBucket = -Infinity

  for (const type of ['ping', 'loss']) {
    if (!Array.isArray(server?.[type])) continue
    for (const row of server[type]) {
      const ts = probeTime(row)
      if (!Number.isFinite(ts) || ts <= 0) continue
      const b = probeBucket(ts, bucketMs)
      if (b > maxBucket) maxBucket = b
      if (!buckets[type].has(b)) buckets[type].set(b, new Map())
      const perLine = buckets[type].get(b)
      for (const n of probeNodes) {
        const val = row[n.id]
        if (!present(val)) continue
        if (!perLine.has(n.id)) perLine.set(n.id, [])
        perLine.get(n.id).push(val)
      }
    }
  }

  if (!Number.isFinite(maxBucket)) return { hasPing: false, hasLoss: false, bucketMs, lines: [] }

  const startBucket = maxBucket - (limit - 1) * bucketMs
  const slots = Array.from({ length: limit }, (_, i) => startBucket + i * bucketMs)

  const hasMetric = (type) =>
    slots.some((b) => {
      const perLine = buckets[type].get(b)
      return perLine && probeNodes.some((n) => perLine.has(n.id))
    })
  const hasPing = hasMetric('ping')
  const hasLoss = hasMetric('loss')
  if (!hasPing && !hasLoss) return { hasPing: false, hasLoss: false, bucketMs, lines: [] }

  const activeNodes = probeNodes.filter((n) =>
    slots.some((b) => buckets.ping.get(b)?.has(n.id) || buckets.loss.get(b)?.has(n.id)),
  )

  const lines = activeNodes.map(({ id, name }) => {
    const build = (type, other) => {
      const samples = slots.map((b) => {
        const cur = summarizeBucket(buckets[type].get(b)?.get(id), type)
        const pair = summarizeBucket(buckets[other].get(b)?.get(id), other)
        return { ts: b, endTs: b + bucketMs, value: cur.value, paired: pair.value, status: cur.status }
      })
      const live = latestReading(server, type, id)
      const fallback = samples.findLast((s) => s.value !== undefined)?.value
      const latest = live !== undefined ? live : fallback
      return {
        latest,
        status: probeStatus(latest, type),
        samples,
      }
    }
    return {
      id,
      name,
      ping: hasPing ? build('ping', 'loss') : null,
      loss: hasLoss ? build('loss', 'ping') : null,
    }
  })

  return { hasPing, hasLoss, bucketMs, lines }
}

function compactBucket(rows, bucketStart) {
  const out = { ts: bucketStart }
  for (const id of ['ct', 'cu', 'cm', 'bd']) {
    const vals = []
    let sawFalse = false
    for (const row of rows) {
      const v = row[id]
      if (v === undefined) continue
      if (v === false) sawFalse = true
      else vals.push(v)
    }
    if (vals.length) out[id] = summarizeBucket(vals, 'ping').value
    else if (sawFalse) out[id] = false
  }
  return out
}

export function appendProbes(server, samples, bucketMs = PROBE_BUCKET_MS, limit = PROBE_BAR_LIMIT) {
  for (const type of ['ping', 'loss']) {
    const incoming = new Map()
    for (const sample of samples) {
      const ts = sample.last_updated
      if (!Number.isFinite(ts) || ts <= 0) continue
      for (const id of ['ct', 'cu', 'cm', 'bd']) {
        const value = sample[type + '_' + id]
        if (value === undefined) continue
        if (!incoming.has(ts)) incoming.set(ts, { ts })
        incoming.get(ts)[id] = value
      }
    }
    if (!incoming.size) continue
    const rows = Array.isArray(server[type]) ? server[type] : []
    const window = new Map(rows.map((row) => [probeTime(row), { ...row, ts: probeTime(row) }]))
    for (const [ts, row] of incoming) window.set(ts, { ...window.get(ts), ...row, ts })
    const sorted = [...window.keys()].filter((ts) => ts > 0 && Number.isFinite(ts)).sort((a, b) => a - b)
    if (!sorted.length) continue
    const latestBucket = probeBucket(sorted.at(-1), bucketMs)
    const minBucket = latestBucket - (limit - 1) * bucketMs

    const olderByBucket = new Map()
    const currentRows = []
    for (const ts of sorted) {
      const b = probeBucket(ts, bucketMs)
      if (b < minBucket) continue
      const row = window.get(ts)
      if (b === latestBucket) currentRows.push(row)
      else {
        if (!olderByBucket.has(b)) olderByBucket.set(b, [])
        olderByBucket.get(b).push(row)
      }
    }
    const compacted = [...olderByBucket.entries()]
      .sort(([a], [b]) => a - b)
      .map(([b, list]) => (list.length === 1 ? list[0] : compactBucket(list, b)))
    server[type] = [...compacted, ...currentRows.slice(-120)]
  }
}
