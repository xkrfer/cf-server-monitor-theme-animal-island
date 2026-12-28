import { onBeforeUnmount, onMounted, ref } from 'vue'

const cards = new WeakMap()
let observer

// Keep the visible row and a buffer warm. Cards outside it still receive data.
export function useNearScreen(card, detail) {
  const near = ref(detail || typeof IntersectionObserver === 'undefined')
  if (near.value) return near
  let element
  onMounted(() => {
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const state = cards.get(entry.target)
        if (state) state.value = entry.isIntersecting
      }
    }, { rootMargin: '450px 0px' })
    element = card.value.$el ?? card.value
    cards.set(element, near)
    observer.observe(element)
  })
  onBeforeUnmount(() => {
    if (!element) return
    observer.unobserve(element)
    cards.delete(element)
  })
  return near
}
