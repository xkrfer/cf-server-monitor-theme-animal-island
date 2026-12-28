<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { t } from '../utils/config'
import { price, traffic } from '../utils/metrics'
import { parseExpiry, remainingValue } from '../utils/billing'

const props = defineProps({ server: Object, flags: Object })
const cost = computed(() => props.flags.show_price && price(props.server))
const usage = computed(() => props.flags.show_tf && traffic(props.server))
const expiry = computed(() => props.flags.show_expire ? parseExpiry(props.server.expire_date) : null)
const finished = ref(null)
const now = ref(Date.now())
const expired = computed(() => finished.value === expiry.value?.ms || expiry.value?.ms <= now.value)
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
    </div>
    <div v-if="cost" class="cost" @pointerenter="refreshQuote" @pointerleave="stopQuote"
      @focusin="refreshQuote" @focusout="stopQuote">
      <span>{{ t('费用', 'Cost') }}{{ cost.cycle ? ' / ' + cost.cycle : '' }}</span>
      <Tip v-if="cost.free" :text="remainingTip" placement="top-start" touch="tap">
        <strong class="free">{{ t('免费', 'Free') }}</strong>
      </Tip>
      <strong v-else class="amount"
        ><Ui
          kind="countup"
          :value="cost.amount"
          :prefix="cost.currency || undefined"
          :tip="remainingTip"
          placement="top-start"
      /></strong>
    </div>
    <div v-if="expiry" class="expiry">
      <time :datetime="server.expire_date"
        >{{ String(server.expire_date).slice(0, 10) }} {{ t('到期', 'expiry') }}</time
      >
      <Tip v-if="expired" :text="expiryTip" placement="top-end" touch="tap">
        <strong class="expired">{{ t('已到期', 'Expired') }}</strong>
      </Tip>
      <Ui
        v-else
        kind="countdown"
        :value="expiry.ms"
        :tip="expiryTip"
        placement="top-end"
        @finish="finished = $event"
      />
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
