// Initial windows may use Unix seconds. Live samples and the chart cursor use milliseconds.
export function probeTime(row) {
  const ts = Number(row?.ts ?? row?.timestamp)
  return ts < 1e10 ? ts * 1000 : ts
}

export function appendProbes(server, samples) {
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
    const window = new Map(rows.map((row) => [probeTime(row), row]))
    for (const [ts, row] of incoming) window.set(ts, { ...window.get(ts), ...row })
    const sorted = [...window.keys()].filter((ts) => ts > 0 && Number.isFinite(ts)).sort((a, b) => a - b)
    const cutoff = sorted.at(-1) - 5 * 60_000
    server[type] = sorted.slice(-120).filter((ts) => ts >= cutoff).map((ts) => window.get(ts))
  }
}
