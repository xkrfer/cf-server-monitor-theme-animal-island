<script setup>
import { computed, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { t, sites, primary, ranges, jwt, admin } from '../utils/config'
import { server, history } from '../utils/api'
import { useFeed, samples } from '../composables/live'
import { mb, gpu, bytes, nodes, probe, present, valid, online } from '../utils/metrics'
import ServerCard from '../components/ServerCard.vue'
import Plot from '../components/Plot.vue'
const route = useRoute(),
  id = route.params.id
const site = sites[Number(route.query.site)] || primary
const index = Math.max(0, site.list?.servers.findIndex((s) => s.id === id) ?? 0)
const current = ref(),
  cursor = ref(null),
  rows = shallowRef([]),
  hours = ref(0.167),
  err = ref(''),
  busy = ref(false)
const lines = nodes(site.config)
let serial = 0
function normalize(row) {
  const out = { ...row }
  if (row.disk && Object.values(row.disk).some((v) => v > 0))
    for (const [k, v] of Object.entries(row.disk)) out['io_' + k] = v
  for (const g of gpu(row)) out['gpu_' + g.id] = g.info
  return out
}
function append(data) {
  const byTime = new Map(rows.value.map((r) => [r.timestamp, r]))
  for (const sample of data) {
    const time = Number(sample.timestamp || sample.last_updated)
    if (!time) continue
    byTime.set(time, { ...byTime.get(time), ...normalize(sample), timestamp: time })
  }
  const sorted = [...byTime.values()].sort((a, b) => a.timestamp - b.timestamp)
  const cutoff = (sorted.at(-1)?.timestamp || Date.now()) - hours.value * 3600000
  rows.value = sorted.filter((r) => r.timestamp >= cutoff)
  if (rows.value.length > 900) rows.value = rows.value.filter((_, i) => i >= 600 || i % 2 === 0)
}
async function change(v) {
  const next = Number(v)
  if (next === hours.value && !err.value) return
  if (next > 24 && !jwt()) {
    location.assign(admin)
    return
  }
  const ticket = ++serial
  cursor.value = null
  hours.value = next
  busy.value = true
  err.value = ''
  rows.value = []
  try {
    const data = await history(site, id, next)
    if (ticket === serial) append(data)
  } catch (e) {
    if (ticket === serial) err.value = e.message
  } finally {
    if (ticket === serial) busy.value = false
  }
}
useFeed(
  site,
  async (refresh, active) => {
    const ticket = ++serial
    busy.value = true
    err.value = ''
    const [s, result] = await Promise.all([
      server(site, id),
      history(site, id, hours.value).catch((e) => ({ error: e.message })),
    ])
    if (!active()) return []
    current.value = s
    if (ticket === serial) {
      cursor.value = null
      busy.value = false
      rows.value = []
      if (result.error) err.value = result.error
      else append(result)
      const replay = []
      samples(s.latestReportUpdates, (_, patch) => replay.push(patch))
      if (replay.length && online(s)) append(replay)
    }
    return [id]
  },
  id,
  (patch) => {
    if (patch.last_updated >= Number(current.value.last_updated || 0)) Object.assign(current.value, patch)
    append([patch])
  },
)
const details = computed(() => {
  const s = current.value,
    flags = { ...site.list?.sysConfig, ...s.sysConfig }
  const pair = (k) => (valid(s[k + '_total']) ? mb(s[k + '_used']) + ' / ' + mb(s[k + '_total']) : null)
  return [
    [t('处理器', 'Processor'), s.cpu_info],
    [t('核心', 'Cores'), s.cpu_cores],
    [t('架构', 'Architecture'), s.arch],
    [t('内核', 'Kernel'), s.kernel_version],
    [t('内存', 'RAM'), pair('ram')],
    ['Swap', pair('swap')],
    [t('磁盘', 'Disk'), pair('disk')],
    [t('负载', 'Load'), s.load_avg],
    [t('进程', 'Processes'), s.processes],
    ['TCP / UDP', [s.tcp_conn ?? '—', s.udp_conn ?? '—'].join(' / ')],
    [t('累计上传', 'Uploaded'), bytes(s.net_tx)],
    [t('累计下载', 'Downloaded'), bytes(s.net_rx)],
    [
      t('网络', 'Network'),
      [s.ip_v4 === '1' ? 'IPv4' : '', s.ip_v6 === '1' ? 'IPv6' : ''].filter(Boolean).join(' / '),
    ],
    [t('标签', 'Tags'), s.tags],
    [t('探针版本', 'Agent'), s.agent_version],
    [t('最近上报', 'Last update'), s.last_updated && new Date(+s.last_updated).toLocaleString()],
    [
      t('本月上行 / 下行', 'Monthly up / down'),
      flags.show_tf && [bytes(s.net_tx_monthly), bytes(s.net_rx_monthly)].join(' / '),
    ],
    ...gpu(s).map((g) => [g.name, valid(g.info) ? g.info + '%' : '—']),
    ...lines.flatMap((n) =>
      ['ping', 'loss'].map((k) => [
        n.name + ' ' + (k === 'ping' ? t('延迟', 'RTT') : t('丢包', 'Loss')),
        probe(s[k + '_' + n.id], k),
      ]),
    ),
  ].filter(([, v]) => v || v === 0)
})
const charts = computed(() => {
  const net = (k) => lines.map((n) => [k + '_' + n.id, n.name])
  const gpus = new Map(
    [current.value, ...rows.value].flatMap((s) => gpu(s).map((g) => ['gpu_' + g.id, g.name])),
  )
  return [
    ['CPU', '%', [['cpu', t('占用', 'Usage')]]],
    [
      t('内存', 'Memory'),
      ' MB',
      [
        ['ram_used', t('内存', 'RAM')],
        ['swap_used', 'Swap'],
      ],
    ],
    [
      t('网络速率', 'Network'),
      'B/s',
      [
        ['net_out_speed', t('上传', 'Upload')],
        ['net_in_speed', t('下载', 'Download')],
      ],
    ],
    [t('磁盘占用', 'Disk usage'), ' MB', [['disk_used', t('已用', 'Used')]]],
    [t('网络延迟', 'Latency'), ' ms', net('ping')],
    [t('丢包率', 'Packet loss'), '%', net('loss')],
    [
      t('磁盘读写', 'Disk I/O'),
      'B/s',
      [
        ['io_read_bps', t('读取', 'Read')],
        ['io_write_bps', t('写入', 'Write')],
      ],
    ],
    [
      'IOPS',
      '',
      [
        ['io_read_iops', t('读取', 'Read')],
        ['io_write_iops', t('写入', 'Write')],
      ],
    ],
    [t('磁盘延时', 'I/O wait'), ' ms', [['io_await_ms', 'await']]],
    ['GPU', '%', [...gpus]],
    [
      t('连接数', 'Connections'),
      '',
      [
        ['tcp_conn', 'TCP'],
        ['udp_conn', 'UDP'],
      ],
    ],
  ]
    .map(([name, unit, fields]) => ({
      name,
      unit,
      lines: fields
        .filter(([k]) => rows.value.some((r) => present(r[k])))
        .map(([id, name]) => ({ id, name })),
    }))
    .filter((c) => c.lines.length)
    .map((c) => ({ ...c, rows: rows.value.filter((row) => c.lines.some((l) => row[l.id] !== undefined)) }))
})
</script>
<template>
  <main class="wrap detail">
    <Ui icon="back" :label="t('返回列表', 'All servers')" @press="$router.push('/')" />
    <template v-if="current">
      <div class="details">
        <ServerCard :s="current" :site="site" :index="index" detail />
        <dl class="panel">
          <div v-for="([key, val], i) in details" :key="i">
            <dt>{{ key }}</dt>
            <dd>{{ val }}</dd>
          </div>
        </dl>
      </div>
      <div class="toolbar">
        <h1><Art name="Activity" :size="30" />{{ t('历史趋势', 'History') }}</h1>
        <Ui
          kind="select"
          :value="String(hours)"
          :options="ranges()"
          :label="t('时间范围', 'Range')"
          @change="change"
        />
      </div>
      <div v-if="err" class="notice" role="alert">
        {{ err }}<Ui :label="t('重试', 'Retry')" @press="change(hours)" />
      </div>
      <div class="empty" v-if="busy || (!charts.length && !err)">
        {{ busy ? t('加载中…', 'Loading…') : t('暂无历史数据', 'No history yet') }}
      </div>
      <section class="charts" v-if="!busy">
        <article class="panel" v-for="c in charts" :key="c.name">
          <h2>{{ c.name }}</h2>
          <Plot
            v-model:cursor="cursor"
            :start="rows[0].timestamp"
            :end="rows.at(-1).timestamp"
            :rows="c.rows"
            :unit="c.unit"
            :lines="c.lines"
          />
        </article>
      </section>
    </template>
  </main>
</template>
