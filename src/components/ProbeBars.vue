<script setup>
import { onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { createRoot } from 'react-dom/client'
import { createElement as el, useState } from 'react'
import { UptimeBar } from './UptimeBar'
import { t, localeInfo } from '../utils/config'
import { num, probe, valid } from '../utils/metrics'

const props = defineProps({
  data: Object,
  near: Boolean,
})

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const host = ref()
let root

function formatMetric(value, type) {
  if (value === null) return { text: t('超时', 'Timeout'), unit: '' }
  if (!valid(value)) return { text: '—', unit: '' }
  if (type === 'loss') return { text: num(value, 1), unit: '%' }
  const n = Number(value)
  return { text: n >= 100 ? String(Math.round(n)) : num(n, 1), unit: 'ms' }
}

function formatRange(startTs, endTs, dateLocale) {
  const fmt = (ts) => new Date(ts).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${fmt(startTs)}–${fmt(endTs)}`
}

function ProbeGrid({ data, labels, dateLocale, animated }) {
  const [hovered, setHovered] = useState(null)
  const both = data.hasPing && data.hasLoss

  function renderCell(line, metric, type, showName) {
    const active = hovered && hovered.lineId === line.id ? hovered : null
    const sample = active ? metric.samples.find((s) => s.ts === active.ts) : null
    const shownValue = sample ? sample.value : metric.latest
    const shownStatus = sample ? sample.status : metric.status
    const formatted = formatMetric(shownValue, type)
    const metricLabel = type === 'ping' ? labels.ping : labels.loss

    const items = metric.samples.map((s) => {
      const range = formatRange(s.ts, s.endTs, dateLocale)
      const pingText = type === 'ping' ? probe(s.value, 'ping') || '—' : probe(s.paired, 'ping') || '—'
      const lossText = type === 'loss' ? probe(s.value, 'loss') || '—' : probe(s.paired, 'loss') || '—'
      const parts = []
      if (data.hasPing) parts.push(`${labels.ping} ${pingText}`)
      if (data.hasLoss) parts.push(`${labels.loss} ${lossText}`)
      const descriptionText = parts.join(' · ')
      const description = el(
        'span',
        { className: 'probe-tip-metrics' },
        parts.flatMap((part, idx) =>
          idx === 0
            ? [el('span', { key: idx, className: 'probe-tip-item' }, part)]
            : [el('span', { key: `sep-${idx}`, className: 'probe-tip-sep' }, ' · '), el('span', { key: idx, className: 'probe-tip-item' }, part)],
        ),
      )
      return {
        key: s.ts,
        status: s.status,
        label: `${line.name} · ${range}`,
        description,
        ariaLabel: `${line.name} ${range}，${labels.status[s.status] || s.status}，${descriptionText}`,
        ts: s.ts,
      }
    })

    return el(
      'div',
      { className: 'probe-col', 'data-probe-type': type },
      el(
        'div',
        { className: 'probe-meta' },
        showName ? el('span', { className: 'probe-label', title: line.name }, line.name) : el('span', { className: 'probe-spacer' }),
        el(
          'strong',
          {
            className: `probe-reading is-${shownStatus}`,
          },
          formatted.text,
          formatted.unit && el('small', null, formatted.unit),
        ),
      ),
      el(UptimeBar, {
        className: 'probe-uptime',
        size: 'small',
        items,
        animated,
        highlightedKey: active && active.type !== type ? active.ts : null,
        statusLabels: labels.status,
        'aria-label': `${line.name} ${metricLabel}`,
        onActiveChange: (item) => {
          setHovered((prev) => {
            if (!item) return prev && prev.lineId === line.id && prev.type === type ? null : prev
            return { lineId: line.id, type, ts: item.ts }
          })
        },
      }),
    )
  }

  return el(
    'div',
    {
      className: `probe-rows${both ? ' dual' : ''}`,
      onClick: (e) => {
        e.preventDefault()
        e.stopPropagation()
      },
    },
    data.lines.map((line) =>
      el(
        'div',
        { key: line.id, className: 'probe-row' },
        line.ping && renderCell(line, line.ping, 'ping', true),
        line.loss && renderCell(line, line.loss, 'loss', !line.ping),
      ),
    ),
  )
}

function paint() {
  if (!root) return
  if (!props.near || !props.data?.lines?.length) {
    root.render(null)
    return
  }
  const labels = {
    ping: t('延迟', 'RTT'),
    loss: t('丢包', 'Loss'),
    status: {
      operational: t('正常', 'Normal'),
      degraded: t('降级', 'Degraded'),
      outage: t('故障', 'Outage'),
      unknown: t('无数据', 'No data'),
    },
  }
  root.render(
    el(ProbeGrid, {
      data: props.data,
      labels,
      dateLocale: localeInfo.value.dateLocale,
      animated: !reducedMotion.matches,
    }),
  )
}

onMounted(() => {
  root = createRoot(host.value)
  watchEffect(paint, { flush: 'post' })
})
onBeforeUnmount(() => root?.unmount())
</script>
<template>
  <div class="probes">
    <div ref="host" class="probe-bars-host" v-show="near"></div>
    <div v-if="!near" class="probe-bars-space" :style="{ '--probe-rows': data.lines.length }"></div>
  </div>
</template>
