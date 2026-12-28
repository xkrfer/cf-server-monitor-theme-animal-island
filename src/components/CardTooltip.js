import { cloneElement, createElement, useEffect, useRef, useState } from 'react'
import { Tooltip } from 'animal-island-ui'

// The whole card is a link. Consume only a touch on a billing value or a held
// gauge, and use the library's focus trigger so tapping elsewhere dismisses it.
export function CardTooltip({ touch, children, ...props }) {
  const [trigger, setTrigger] = useState('hover')
  const timer = useRef()
  const held = useRef(false)
  const cancel = () => clearTimeout(timer.current)
  useEffect(() => cancel, [])
  const child = cloneElement(children, {
    tabIndex: trigger === 'focus' ? -1 : undefined,
    onPointerEnter(e) {
      if (e.pointerType === 'mouse') setTrigger('hover')
    },
    onPointerDown(e) {
      cancel()
      held.current = false
      if (e.pointerType !== 'touch') return
      setTrigger('focus')
      const target = e.currentTarget
      timer.current = setTimeout(() => {
        held.current = true
        target.focus({ preventScroll: true })
      }, 450)
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu(e) {
      if (trigger === 'focus') e.preventDefault()
    },
    onClick(e) {
      if (trigger !== 'focus' || (touch !== 'tap' && !held.current)) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.focus({ preventScroll: true })
    },
  })
  return createElement(Tooltip, { ...props, trigger, variant: 'island', bordered: true }, child)
}
