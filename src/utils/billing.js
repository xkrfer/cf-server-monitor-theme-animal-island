const DAY = 86_400_000
export const warningDays = [7, 3]
export function expiryStage(left) {
  if (left <= 0) return 'expired'
  if (left <= warningDays[1] * DAY) return 'hot'
  if (left <= warningDays[0] * DAY) return 'warn'
  return ''
}
const fixedDays = { day: 1, week: 7, thirty_days: 30 }
const calendarMonths = {
  month: 1,
  quarter: 3,
  half_year: 6,
  year: 12,
  two_years: 24,
  three_years: 36,
  four_years: 48,
  five_years: 60,
}

export function parseExpiry(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  // A bare ISO date would otherwise be parsed at midnight UTC.
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw)
  const ms = Date.parse(dateOnly ? raw + 'T00:00:00' : raw)
  if (!Number.isFinite(ms)) return null
  if (dateOnly && new Date(raw).toISOString().slice(0, 10) !== raw) return null
  const zone = raw.match(/([+-])(\d\d):?(\d\d)$/)
  const offset = zone
    ? (zone[1] === '-' ? -1 : 1) * (+zone[2] * 60 + +zone[3]) * 60_000
    : /Z$/i.test(raw) ? 0 : null
  return { raw, ms, offset }
}

// Count whole prepaid periods, then prorate just the partial period. Anchor each
// boundary at the expiry day so March 31 -> February 28 -> January 31 does not drift.
export function remainingValue(amount, cycle, expiry, now) {
  const { ms, offset } = expiry
  const left = Math.max(0, ms - now)
  if (Object.hasOwn(fixedDays, cycle)) return (amount * left) / (fixedDays[cycle] * DAY)
  if (!Object.hasOwn(calendarMonths, cycle)) return null
  if (!left) return 0
  const months = calendarMonths[cycle]
  const end = new Date(ms + (offset ?? 0))
  const today = new Date(now + (offset ?? 0))
  const monthIndex = (d) => offset == null
    ? d.getFullYear() * 12 + d.getMonth()
    : d.getUTCFullYear() * 12 + d.getUTCMonth()
  function boundary(n) {
    const d = new Date(end)
    if (offset == null) {
      d.setMonth(end.getMonth() - n * months + 1, 0)
      return d.setDate(Math.min(end.getDate(), d.getDate()))
    }
    d.setUTCMonth(end.getUTCMonth() - n * months + 1, 0)
    return d.setUTCDate(Math.min(end.getUTCDate(), d.getUTCDate())) - offset
  }
  let whole = Math.max(0, Math.floor((monthIndex(end) - monthIndex(today)) / months))
  if (whole && boundary(whole) < now) whole--
  const until = boundary(whole)
  return amount * (whole + (until - now) / (until - boundary(whole + 1)))
}
