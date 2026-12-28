<script setup>
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import { hideTip, showTip } from './sharedTip'

const props = defineProps({
  text: String,
  placement: { type: String, default: 'top' },
  block: Boolean,
  touch: String,
})
const target = ref()
const id = useId()
let timer, held, touching
function show(update = false) {
  showTip(target.value, { id, text: props.text, placement: props.placement }, update)
}
function cancel() {
  clearTimeout(timer)
}
function down(e) {
  cancel()
  held = false
  touching = e.pointerType === 'touch'
  if (!touching || !props.touch || !props.text) return
  timer = setTimeout(() => {
    held = true
    show()
  }, 450)
}
function click(e) {
  if (!touching || !props.text || (props.touch !== 'tap' && !held)) return
  e.preventDefault()
  e.stopPropagation()
  target.value.focus({ preventScroll: true })
  show()
}
watch(() => [props.text, props.placement], () => show(true))
onBeforeUnmount(() => {
  cancel()
  hideTip(target.value)
})
</script>
<template>
  <span ref="target" class="tip-wrap" :class="{ block }" :tabindex="touch && text ? -1 : undefined"
    @pointerenter="$event.pointerType !== 'touch' && show()"
    @pointerleave="$event.pointerType !== 'touch' && hideTip(target)"
    @pointerdown="down" @pointerup="cancel" @pointercancel="cancel"
    @contextmenu="touching && touch && $event.preventDefault()"
    @click.capture="click" @focusout="hideTip(target)"
  ><slot /></span>
</template>
