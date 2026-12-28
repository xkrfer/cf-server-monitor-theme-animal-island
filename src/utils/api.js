import { http } from './http'
import { hours, jwt } from './config'
const inflight = new Map()
export function list(site, refresh = false) {
  if (inflight.has(site)) return inflight.get(site)
  if (!refresh && site.list) return Promise.resolve(site.list)
  const task = http(site, '/api/servers')
    .then((result) => {
      if (!Array.isArray(result.servers) || !result.stats) throw Error('Invalid /api/servers')
      site.list = result
      return site.list
    })
    .finally(() => inflight.delete(site))
  inflight.set(site, task)
  return task
}
export const server = (site, id) => http(site, '/api/server?id=' + encodeURIComponent(id))
export function history(site, id, range) {
  if (!hours.includes(range)) throw Error('Invalid hours')
  return http(site, '/api/history/all?id=' + encodeURIComponent(id) + '&hours=' + range)
}
export async function saveLayout(site, value) {
  if (!jwt()) throw Error('Login required')
  const opts = { ...site.config.theme_options, island_layout: value }
  const saved = await http(site, '/api/theme_options', { theme_options: opts })
  site.config.theme_options = saved.theme_options
}
