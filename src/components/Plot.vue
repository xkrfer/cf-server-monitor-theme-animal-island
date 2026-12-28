<script setup>
import { computed, ref, useId } from 'vue'
import { valid, num, present, bytes } from '../utils/metrics'
import { t } from '../utils/config'
import { smoothCurve } from '../utils/curve'
const p = defineProps({ rows: Array, lines: Array, mini: Boolean, unit: String })
const plotId = useId()
const pointer = ref(null)
const at = (r) => Number(r.timestamp ?? r.ts)
const width = 500,
  height = computed(() => (p.mini ? 38 : 132))
const values = computed(() => p.lines.map((line) => p.rows.map((r) => r[line.id])))
const max = computed(() => Math.max(1, ...values.value.flat().filter(valid)))
const times = computed(() => p.rows.map(at))
const x = (i) => (width * (times.value[i] - times.value[0])) / (times.value.at(-1) - times.value[0] || 1)
const y = (n) => height.value - 4 - ((height.value - 8) * n) / max.value
const curves = computed(() =>
  values.value.map((series) =>
    smoothCurve(
      series.map((v, i) => (valid(v) ? [x(i), y(v)] : null)),
      y(0),
      !p.mini,
    ),
  ),
)
const active = computed(() => {
  if (pointer.value === null) return p.rows.length - 1
  let best = 0
  for (let i = 1; i < p.rows.length; i++)
    if (Math.abs(x(i) - pointer.value) < Math.abs(x(best) - pointer.value)) best = i
  return best
})
// A real-time update may only include one of the plotted series.
function legendValue(j) {
  const series = values.value[j]
  if (pointer.value !== null) return series[active.value]
  return series.findLast((v) => v !== undefined)
}
function inspect(e) {
  const box = e.currentTarget.getBoundingClientRect()
  pointer.value = (width * (e.clientX - box.left)) / box.width
}
const stamp = (v) =>
  new Date(v).toLocaleString([], {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
const format = (n) =>
  n === null ? t('超时', 'Timeout') : !valid(n) ? '—' : p.unit === 'B/s' ? bytes(n, true) : num(n, 2) + p.unit
</script>
<template>
  <div class="plot" :class="{ tiny: mini }">
    <div class="legend" v-if="!mini">
      <template v-for="(line, j) in lines" :key="line.id">
        <span v-if="present(legendValue(j))" :style="{ '--series': 'var(--line' + j + ')' }"
          >{{ line.name }} <b>{{ format(legendValue(j)) }}</b></span
        >
      </template>
    </div>
    <div v-if="!mini" class="ceiling">{{ format(max) }}</div>
    <svg
      :viewBox="'0 0 500 ' + height"
      preserveAspectRatio="none"
      @pointermove="!mini && inspect($event)"
      @pointerleave="pointer = null"
      aria-hidden="true"
    >
      <template v-if="!mini">
        <line
          v-for="i in 5"
          :key="i"
          x1="0"
          :x2="width"
          :y1="4 + ((i - 1) * (height - 8)) / 4"
          :y2="4 + ((i - 1) * (height - 8)) / 4"
          stroke="var(--animal-rule)"
          :stroke-dasharray="i === 5 ? 'none' : '4 6'"
        />
        <defs>
          <linearGradient
            v-for="(_, j) in curves"
            :key="j"
            :id="plotId + '-fill-' + j"
            x1="0"
            x2="0"
            y1="0"
            y2="1"
          >
            <stop offset="0%" :stop-color="'var(--line' + j + ')'" stop-opacity=".2" />
            <stop offset="100%" :stop-color="'var(--line' + j + ')'" stop-opacity=".01" />
          </linearGradient>
        </defs>
        <path
          v-for="(c, j) in curves"
          :key="plotId + j"
          :d="c.area"
          :fill="'url(#' + plotId + '-fill-' + j + ')'"
        />
      </template>
      <g v-for="(c, j) in curves" :key="j" :style="{ color: 'var(--line' + j + ')' }">
        <path
          :d="c.path"
          fill="none"
          stroke="currentColor"
          :stroke-width="mini ? 1.7 : 2.6"
          vector-effect="non-scaling-stroke"
          stroke-linejoin="round"
          stroke-linecap="round"
        />
        <circle v-for="([a, b], i) in c.singles" :key="i" :cx="a" :cy="b" r="2" fill="currentColor" />
      </g>
      <g v-if="pointer !== null" pointer-events="none">
        <line
          :x1="x(active)"
          :x2="x(active)"
          y1="0"
          :y2="height"
          stroke="currentColor"
          stroke-opacity=".45"
          stroke-dasharray="4 4"
        />
        <template v-for="(series, j) in values" :key="j">
          <circle
            v-if="valid(series[active])"
            :cx="x(active)"
            :cy="y(series[active])"
            r="4"
            fill="var(--animal-paper)"
            :stroke="'var(--line' + j + ')'"
            stroke-width="2.5"
            vector-effect="non-scaling-stroke"
          />
        </template>
      </g>
    </svg>
    <div v-if="!mini" class="axis">
      <span>{{ stamp(times[0]) }}</span><b>{{ stamp(times[active]) }}</b>
    </div>
  </div>
</template>
