import { t } from './config'
export const present = (x) => x !== false && x !== undefined
export const valid = (x) => x != null && x !== false && Number.isFinite(Number(x))
export const online = (s) => Date.now() - Number(s.last_updated) < 300000
export const pct = (used, total) => (valid(used) && total > 0 ? (100 * used) / total : undefined)
export const num = (v, places = 1) => (valid(v) ? String(+Number(v).toFixed(places)) : '—')
export function bytes(value, speed = false) {
  if (!valid(value)) return '—'
  const n = Math.max(0, value)
  const index = Math.min(5, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)))
  return num(n / 1024 ** index, 2) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB', 'PB'][index] + (speed ? '/s' : '')
}
export const mb = (v) => (valid(v) ? bytes(v * 1048576) : '—')
export function uptime(s) {
  const diff = Date.now() - Number(s.boot_time)
  if (!Number(s.boot_time) || diff < 0) return '—'
  return diff >= 86400000
    ? Math.floor(diff / 86400000) + t(' 天', ' d')
    : diff >= 3600000
      ? Math.floor(diff / 3600000) + t(' 小时', ' h')
      : Math.floor(diff / 60000) + t(' 分钟', ' min')
}
export function gpu(s) {
  try {
    const value = typeof s.gpu_info === 'string' ? JSON.parse(s.gpu_info) : s.gpu_info
    return Array.isArray(value) ? value.filter((g) => g && g.id != null) : []
  } catch {
    return []
  }
}
export function nodes(config) {
  return ['ct', 'cu', 'cm', 'bd', 'node_1', 'node_2', 'node_3', 'node_4'].map((id, i) => ({
    id,
    name:
      config[(i < 4 ? 'custom_' : '') + id + '_name'] || ['CT', 'CU', 'CM', 'BGP'][i] || 'Node ' + (i - 3),
  }))
}
export const probe = (n, type) =>
  n === null ? t('超时', 'Timeout') : valid(n) ? num(n, 2) + (type === 'ping' ? ' ms' : '%') : ''
export function osIcon(os = '') {
  const match = os
    .toLowerCase()
    .match(
      /ubuntu|debian|windows|centos|fedora|arch|gentoo|alpine|oracle|rocky|macos|openwrt|al[m]a|alibaba|armbian|proxmox|redhat|mint/,
    )
  if (!match) return 'os-unknown.svg'
  return 'os-' + match[0] + '.' + ({ alpine: 'webp', armbian: 'png', proxmox: 'ico' }[match[0]] || 'svg')
}
export function price(s) {
  const p = String(s.price ?? '').trim()
  if (!p) return ''
  if (['0', '-1'].includes(p)) return t('免费', 'Free')
  const cycle =
    { month: t('月', 'mo'), year: t('年', 'yr'), quarter: t('季', 'qtr'), day: t('天', 'day') }[
      s.billing_cycle
    ] || s.billing_cycle
  return (s.currency || '') + p + (cycle ? ' / ' + cycle : '')
}
