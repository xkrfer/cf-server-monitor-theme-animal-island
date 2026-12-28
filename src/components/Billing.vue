<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { t } from '../utils/config'
import { level, price, traffic } from '../utils/metrics'
import { expiryStage, parseExpiry, remainingValue, warningDays } from '../utils/billing'

const props = defineProps({ server: Object, flags: Object, near: Boolean })
const cost = computed(() => props.flags.show_price && price(props.server))
const usage = computed(() => props.flags.show_tf && traffic(props.server))
const expiry = computed(() => props.flags.show_expire ? parseExpiry(props.server.expire_date) : null)
const now = ref(Date.now())
const stage = computed(() => expiryStage(expiry.value?.ms - now.value))
const expired = computed(() => stage.value === 'expired')
// Wake up at the next colour change, even if nobody hovers over the price.
watch([expiry, () => props.near], ([end, near], _, cleanup) => {
  if (!end || !near) return
  let timer
  function update() {
    now.value = Date.now()
    const left = end.ms - now.value
    const days = [...warningDays, 0].find((days) => days * 86400000 < left)
    if (days != null) timer = setTimeout(update, Math.min(86400000, left - days * 86400000))
  }
  update()
  cleanup(() => clearTimeout(timer))
}, { immediate: true })
let tick
function refreshQuote() {
  now.value = Date.now()
  if (!tick && expiry.value && !expired.value && !cost.value.free)
    tick = setInterval(() => (now.value = Date.now()), 1000)
}
function stopQuote() {
  clearInterval(tick)
  tick = null
}
onBeforeUnmount(stopQuote)
const remainingTip = computed(() => {
  if (!cost.value || !props.flags.show_expire) return ''
  if (cost.value.free) return `${t('剩余价值', 'Remaining value')}: ${t('免费', 'Free')}`
  if (!expiry.value) return ''
  const value = remainingValue(cost.value.amount, props.server.billing_cycle, expiry.value, expired.value ? expiry.value.ms : now.value)
  if (value == null) return ''
  return `${t('剩余价值', 'Remaining value')}: ${cost.value.currency}${value.toFixed(2)}`
})
const expiryTip = computed(() =>
  expiry.value ? `${t('到期时间', 'Expires')}: ${expiry.value.raw}` : '',
)
</script>
<template>
  <div class="billing" v-if="cost || usage || expiry">
    <div class="quota" v-if="usage">
      <span>{{ usage.label }}{{ usage.used && usage.limit ? t(' / 总额', ' / limit') : '' }}</span>
      <strong>{{ usage.used }}<span v-if="usage.used && usage.limit"> / </span>{{ usage.limit }}</strong>
      <div v-if="usage.percent != null" class="track traffic-meter" :class="level(usage.percent)"
        role="progressbar" :aria-label="usage.label"
        :aria-valuenow="Math.min(100, usage.percent)" :aria-valuetext="usage.used + ' / ' + usage.limit">
        <div :style="{ width: Math.min(100, usage.percent) + '%' }"></div>
      </div>
    </div>
    <div v-if="cost" class="cost" @pointerenter="refreshQuote" @pointerleave="stopQuote"
      @focusin="refreshQuote" @focusout="stopQuote">
      <span>{{ t('费用', 'Cost') }}{{ cost.cycle ? ' / ' + cost.cycle : '' }}</span>
      <Tip :text="remainingTip" placement="top-start" touch="tap">
        <strong v-if="cost.free" class="free">{{ t('免费', 'Free') }}</strong>
        <strong v-else class="amount">
          <Ui v-if="near" kind="countup" :value="cost.amount" :prefix="cost.currency || undefined" />
          <span v-else class="idle">{{ cost.currency }}{{ cost.amount.toFixed(2) }}</span>
        </strong>
      </Tip>
    </div>
    <div v-if="expiry" class="expiry" :class="expired ? 'past' : stage">
      <time :datetime="server.expire_date"
        >{{ String(server.expire_date).slice(0, 10) }} {{ t('到期', 'expiry') }}</time
      >
      <Tip :text="expiryTip" placement="top-end" touch="tap">
        <strong v-if="expired" class="expired">{{ t('已到期', 'Expired') }}</strong>
        <Ui v-else-if="near" kind="countdown" :value="expiry.ms" @finish="now = $event" />
        <span v-else class="idle" aria-hidden="true">—</span>
      </Tip>
    </div>
  </div>
</template>
<style scoped>
.billing {
  container-type: inline-size;
  margin-top: auto;
  border-top: 2px dashed var(--animal-rule);
  padding-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px 6px;
  font-size: 13px;
  font-weight: 700;
  color: var(--animal-text-color-secondary);
}
.quota {
  width: 100%;
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
}
.quota strong {
  color: var(--animal-text-color);
}
.traffic-meter {
  width: 100%;
  height: 6px;
  margin-top: 3px;
}
.idle {
  display: inline-block;
  min-height: 28px;
}
.expiry.warn time {
  color: var(--animal-warn-text);
}
.expiry.hot time,
.expiry.past time {
  color: var(--animal-down);
}
.cost,
.expiry {
  display: grid;
  justify-items: start;
  gap: 5px;
}
.cost + .expiry {
  margin-left: auto;
  justify-items: end;
}
.billing :deep([role='status']),
.billing :deep([role='timer']) {
  zoom: 0.74;
}
.amount {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 16px;
  color: var(--animal-text-color);
}
.free,
.expired {
  align-self: center;
  color: var(--animal-up);
  font-size: 16px;
}
.expired {
  color: var(--animal-down);
}
@container (max-width: 295px) {
  .billing :deep([role='status']),
  .billing :deep([role='timer']) {
    zoom: 0.65;
  }
}
</style>
