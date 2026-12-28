import { createElement as el, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Tooltip } from 'animal-island-ui'

// Vue handles pointer gestures on the real content. Mount the library's hover
// trigger only for the active target, without moving Vue slots into React.
function Anchor({ onMouseEnter, 'aria-describedby': id }) {
  useLayoutEffect(() => {
    onMouseEnter()
  }, [])
  useLayoutEffect(() => {
    const target = host.parentElement
    if (!target || !id) return
    target.setAttribute('aria-describedby', id)
    return () => target.removeAttribute('aria-describedby')
  }, [id])
  return null
}

let host, root
function dismiss() {
  host?.remove()
  root?.render(null)
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('keydown', escape)
}
function outside(event) {
  if (!host.parentElement?.contains(event.target)) dismiss()
}
function escape(event) {
  if (event.key === 'Escape') dismiss()
}
export function hideTip(target) {
  if (target && host?.parentElement === target) dismiss()
}
export function showTip(target, props, update = false) {
  if (!target || (update && host?.parentElement !== target)) return
  if (!props.text) return hideTip(target)
  if (!root) {
    host = document.createElement('span')
    host.className = 'tip-layer'
    root = createRoot(host)
  }
  if (host.parentElement !== target) {
    target.append(host)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
  }
  const box = target.getBoundingClientRect()
  const center = (box.left + box.right) / 2
  const room = Math.min(center, document.documentElement.clientWidth - center)
  host.style.setProperty('--tip-center-width', Math.max(0, 2 * (room - 8)) + 'px')
  let placement = props.placement
  if (box.top < 80) placement = placement.replace('top', 'bottom')
  if (box.bottom > innerHeight - 80) placement = placement.replace('bottom', 'top')
  root.render(el(Tooltip, {
    title: props.text,
    placement,
    variant: 'island',
    bordered: true,
    key: props.id,
  }, el(Anchor)))
}

if (import.meta.hot) import.meta.hot.dispose(() => {
  dismiss()
  root?.unmount()
})
