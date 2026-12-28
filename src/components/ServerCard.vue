<script setup>
import { computed, ref, watchEffect } from 'vue'
import { t, sites } from '../utils/config'
import {
  bytes,
  mb,
  pct,
  num,
  valid,
  uptime,
  osIcon,
  online,
  nodes,
  probe,
  present,
  price,
} from '../utils/metrics'
import Plot from './Plot.vue'
const p = defineProps({ s: Object, site: Object, index: Number, compact: Boolean, detail: Boolean })
const portraits = import.meta.glob('../assets/friend*.webp', { eager: true, import: 'default' })
const portrait = computed(() => portraits['../assets/friend' + (p.index % 9) + '.webp'])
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
const paths = computed(() => {
  if (p.compact || p.detail || flags.value.show_three_net_details !== true) return []
  return ['ping', 'loss'].flatMap((type) => {
    const points = p.s[type]
    if (!points?.length) return []
    const lines = nodes(p.site.config)
      .slice(0, 4)
      .filter((n) => points.some((pt) => present(pt[n.id])))
    return lines.length ? [{ type, points, lines }] : []
  })
})
const to = computed(() => ({
  path: '/server/' + encodeURIComponent(p.s.id),
  query: sites.length > 1 ? { site: p.site.index } : {},
}))
const extra = computed(() =>
  [
    flags.value.show_price && price(p.s),
    flags.value.show_expire && p.s.expire_date && p.s.expire_date + t(' 到期', ' expiry'),
    flags.value.show_tf && p.s.traffic_limit && p.s.traffic_limit,
  ].filter(Boolean),
)
</script>
<template>
  <component
    :is="detail ? 'article' : 'RouterLink'"
    :to="detail ? undefined : to"
    class="server"
    :class="{ offline: !up }"
  >
    <div class="identity">
      <img :src="portrait" class="portrait" alt="" />
      <div class="who">
        <h2 :title="s.name">{{ s.name || s.id }}</h2>
        <div class="meta">
          <img
            v-if="/^[a-z]{2}$/i.test(s.region)"
            class="flag"
            :alt="s.region"
            :title="s.region"
            :src="site.base + '/flags/' + s.region.toLowerCase() + '.svg'"
          />
          <span v-if="s.server_group">{{ s.server_group }}</span>
          <img v-if="s.os" class="os" alt="" :src="site.base + '/os-icons/' + osIcon(s.os)" />
          <span>{{ s.os }}</span>
        </div>
      </div>
      <span class="badge"><i class="dot"></i>{{ up ? t('在线', 'Online') : t('离线', 'Offline') }}</span>
    </div>
    <div class="gauges">
      <div class="gauge" v-for="[label, value, hint] in gauges" :key="label" :title="hint">
        <span>{{ label }}</span>
        <div class="track">
          <div :style="{ width: (valid(value) ? Math.min(100, Math.max(0, value)) : 0) + '%' }"></div>
        </div>
        <b>{{ valid(value) ? num(value) + '%' : '—' }}</b>
      </div>
    </div>
    <div class="rates">
      <span :title="t('上传', 'Upload')"
        ><Art name="ArrowUp" :size="18" />{{ bytes(s.net_out_speed, true) }}</span
      >
      <span :title="t('下载', 'Download')"
        ><Art name="ArrowDown" :size="18" />{{ bytes(s.net_in_speed, true) }}</span
      >
      <span :title="t('运行时间', 'Uptime')"><Art name="Clock" :size="17" />{{ uptime(s) }}</span>
    </div>
    <div class="mini" v-for="{ points, lines, type } in paths" :key="type">
      <span>{{ type === 'ping' ? t('延迟', 'RTT') : t('丢包', 'Loss') }}</span>
      <Plot :rows="points" :lines="lines" mini />
      <span class="tip"
        ><span v-for="n in lines.filter((item) => present(points.at(-1)[item.id]))" :key="n.id"
          >{{ n.name }} {{ probe(points.at(-1)[n.id], type) }}</span
        ></span
      >
    </div>
    <div v-if="extra.length && !compact && !detail" class="extra">
      <span v-for="x in extra" :key="x">{{ x }}</span>
    </div>
  </component>
</template>
