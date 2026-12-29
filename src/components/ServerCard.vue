<script>
// Build the shared list once, keeping friend10 after friend9.
const files = import.meta.glob('../assets/friend*.webp', { eager: true, import: 'default' })
const portraits = Object.keys(files)
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  .map((path) => files[path])
</script>

<script setup>
import { computed, ref, watchEffect } from 'vue'
import { t, localeInfo, sites } from '../utils/config'
import { probeTime } from '../utils/probes'
import { bytes, mb, pct, num, valid, uptime, osIcon, online, nodes, probe, present, level } from '../utils/metrics'
import { useNearScreen } from '../composables/nearScreen'
import { portraitIndex, shortOsName } from '../utils/servers'
import Plot from './Plot.vue'
import Billing from './Billing.vue'
const p = defineProps({ s: Object, site: Object, compact: Boolean, detail: Boolean })
const card = ref()
const near = useNearScreen(card, p.detail)
const portrait = computed(() => portraits[portraitIndex(p.s.id, portraits.length)])
const os = computed(() => typeof p.s.os === 'string' ? p.s.os.trim() : '')
const osName = computed(() => p.detail ? os.value : shortOsName(os.value))
const detailStatus = ref(false)
watchEffect((cleanup) => {
  if (!p.detail) return
  detailStatus.value = online(p.s)
  if (detailStatus.value) {
    const timer = setTimeout(
      () => {
        detailStatus.value = online(p.s)
      },
      Number(p.s.last_updated) + 300001 - Date.now(),
    )
    cleanup(() => clearTimeout(timer))
  }
})
const up = computed(() => (p.detail ? detailStatus.value : (p.s.live ?? online(p.s))))
const flags = computed(() => ({ ...p.site.list?.sysConfig, ...p.s.sysConfig }))
const gauges = computed(() => [
  ['CPU', p.s.cpu, p.s.cpu_info],
  [t('内存', 'RAM'), pct(p.s.ram_used, p.s.ram_total), mb(p.s.ram_used) + ' / ' + mb(p.s.ram_total)],
  [t('磁盘', 'Disk'), pct(p.s.disk_used, p.s.disk_total), mb(p.s.disk_used) + ' / ' + mb(p.s.disk_total)],
])
const cursor = ref(null)
const tipBelow = ref(false)
const probeNodes = computed(() => nodes(p.site.config).slice(0, 4))
const paths = computed(() => {
  if (p.compact || p.detail || flags.value.show_three_net_details !== true) return []
  return ['ping', 'loss']
    .flatMap((type) => {
      if (!Array.isArray(p.s[type])) return []
      const points = !near.value ? p.s[type] : p.s[type]
        .map((row) => ({ ...row, timestamp: probeTime(row) }))
        .filter((row) => Number.isFinite(row.timestamp) && row.timestamp > 0)
        .sort((a, b) => a.timestamp - b.timestamp)
      const label = type === 'ping' ? t('延迟', 'RTT') : t('丢包', 'Loss')
      return points.length ? [{ type, label, points }] : []
    })
    .filter((path) => path.points.some((row) => probeNodes.value.some((n) => present(row?.[n.id]))))
})
const probeLines = computed(() =>
  probeNodes.value.filter((n) => paths.value.some((path) => path.points.some((row) => present(row[n.id])))),
)
const start = computed(() => Math.min(...paths.value.map((path) => path.points[0].timestamp)))
const end = computed(() => Math.max(...paths.value.map((path) => path.points.at(-1).timestamp)))
const preview = computed(() => {
  const samples = paths.value.map((path) => path.points.find((row) => row.timestamp === cursor.value))
  return probeLines.value.map(({ id, name }) => ({
    id,
    name,
    values: samples.map((row, i) => probe(row?.[id], paths.value[i].type) || '—'),
  }))
})
let dragStart = null
function guardClick(event) {
  if (dragStart != null && Math.abs(event.clientX - dragStart) > 4) event.preventDefault()
  dragStart = null
}
const to = computed(() => ({
  path: '/server/' + encodeURIComponent(p.s.id),
  query: sites.length > 1 ? { site: p.site.index } : {},
}))
</script>
<template>
  <component
    ref="card"
    :is="detail ? 'article' : 'RouterLink'"
    :to="detail ? undefined : to"
    class="server"
    :class="{ offline: !up }"
    @dragstart="cursor != null && $event.preventDefault()"
  >
    <div class="identity">
      <img :src="portrait" class="portrait" alt="" />
      <div class="who">
        <Tip :text="s.name" block>
          <h2>{{ s.name || s.id }}</h2>
        </Tip>
        <div class="meta">
          <Tip v-if="/^[a-z]{2}$/i.test(s.region)" :text="s.region">
            <img
              class="flag"
              :alt="s.region"
              :src="site.base + '/flags/' + s.region.toLowerCase() + '.svg'"
            />
          </Tip>
          <span v-else-if="s.region" class="region" :title="s.region">{{ s.region }}</span>
          <span v-if="s.server_group" class="grp">{{ s.server_group }}</span>
          <Tip v-if="os" class="os-info" :text="detail ? '' : os" :touch="detail ? undefined : 'hold'">
            <img class="os" alt="" :src="site.base + '/os-icons/' + osIcon(os)" />
            <span class="os-name">{{ osName }}</span>
          </Tip>
        </div>
      </div>
      <span class="badge"><i class="dot"></i>{{ up ? t('在线', 'Online') : t('离线', 'Offline') }}</span>
    </div>
    <div class="gauges">
      <Tip v-for="[label, value, hint] in gauges" :key="label" :text="hint" block touch="hold">
        <div class="gauge" :class="level(value)">
          <span>{{ label }}</span>
          <div class="track">
            <div :style="{ width: (valid(value) ? Math.min(100, Math.max(0, value)) : 0) + '%' }"></div>
          </div>
          <b>{{ valid(value) ? num(value) + '%' : '—' }}</b>
        </div>
      </Tip>
    </div>
    <div class="rates">
      <Tip :text="t('上传', 'Upload')">
        <span><Art name="Upload" :size="18" />{{ bytes(s.net_out_speed, true) }}</span>
      </Tip>
      <Tip :text="t('下载', 'Download')">
        <span><Art name="Download" :size="18" />{{ bytes(s.net_in_speed, true) }}</span>
      </Tip>
      <Tip :text="t('运行时间', 'Uptime')" placement="top-end">
        <span><Art name="Clock" :size="17" />{{ uptime(s) }}</span>
      </Tip>
    </div>
    <div
      v-if="paths.length"
      class="probes"
      @pointerenter="tipBelow = $event.currentTarget.getBoundingClientRect().top < 150"
      @pointerdown="dragStart = $event.clientX"
      @click="guardClick"
    >
      <template v-for="{ points, label, type } in paths" :key="type">
        <span class="mini">{{ label }}</span>
        <Plot v-if="near" v-model:cursor="cursor" :start="start" :end="end" :rows="points" :lines="probeLines" mini />
        <div v-else class="plot-space"></div>
      </template>
      <div
        v-if="cursor != null"
        class="tip"
        :class="{ below: tipBelow }"
        :style="{ gridTemplateColumns: 'minmax(0, 1fr) repeat(' + paths.length + ', auto)' }"
      >
        <time :title="new Date(cursor).toLocaleString(localeInfo.dateLocale)">{{
          new Date(cursor).toLocaleTimeString(localeInfo.dateLocale, { hour12: false })
        }}</time>
        <b v-for="{ type, label } in paths" :key="type">{{ label }}</b>
        <template v-for="(line, j) in preview" :key="line.id">
          <span :style="{ '--series': 'var(--line' + j + ')' }">{{ line.name }}</span>
          <strong v-for="(value, k) in line.values" :key="k">{{ value }}</strong>
        </template>
      </div>
    </div>
    <Billing v-if="!compact" :server="s" :flags="flags" :near="near" />
  </component>
</template>
