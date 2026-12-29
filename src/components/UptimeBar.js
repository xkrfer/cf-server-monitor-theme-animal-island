// Synced from guokaigdg/animal-island-ui PR #95 (commit 7bcc3fc2) until published to npm.
import { createElement as el, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import classNames from 'classnames'
import './uptime-bar.css'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const DEFAULT_STATUS_LABELS = {
  operational: '正常',
  degraded: '降级',
  outage: '故障',
  maintenance: '维护中',
  unknown: '无数据',
}

const SIZE_CLASS = {
  small: 'animal-uptime-size-small',
  middle: 'animal-uptime-size-middle',
  large: 'animal-uptime-size-large',
}

const STATUS_CLASS = {
  operational: 'animal-uptime-status-operational',
  degraded: 'animal-uptime-status-degraded',
  outage: 'animal-uptime-status-outage',
  maintenance: 'animal-uptime-status-maintenance',
  unknown: 'animal-uptime-status-unknown',
}

const MAX_STAGGER_MS = 240
const ARROW_EDGE_INSET = 14

function itemKey(item, index) {
  return item.key === undefined ? `index:${index}` : `key:${item.key}`
}

function readableText(node) {
  if (typeof node === 'string') {
    const trimmed = node.trim()
    return trimmed.length > 0 ? trimmed : null
  }
  if (typeof node === 'number') return String(node)
  return null
}

function buildAriaLabel(item, index, statusText) {
  if (item.ariaLabel) return item.ariaLabel
  const parts = [readableText(item.label) ?? `第 ${index + 1} 项`, statusText, readableText(item.description)]
  return parts.filter(Boolean).join('，')
}

export function UptimeBar({
  items,
  size = 'middle',
  tooltip = true,
  tooltipRender,
  startLabel,
  summary,
  endLabel,
  statusLabels,
  onItemClick,
  onActiveChange,
  highlightedKey = null,
  emptyText = '暂无状态记录',
  animated = true,
  className,
  style,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
  ...rest
}) {
  const [activeKey, setActiveKey] = useState(null)
  const [rovingKey, setRovingKey] = useState(null)
  const focusDismissed = useRef(false)
  const lastActive = useRef(null)
  const [tipCoords, setTipCoords] = useState(null)

  const wrapRef = useRef(null)
  const tooltipRef = useRef(null)
  const barRefs = useRef([])
  const tooltipId = `animal-uptime-tip-${useId().replace(/:/g, '')}`

  const keys = items.map(itemKey)
  const activeIndex = activeKey === null ? -1 : keys.indexOf(activeKey)
  const syncedKey = highlightedKey == null ? null : `key:${highlightedKey}`
  const rovingIndex = rovingKey === null ? 0 : keys.indexOf(rovingKey)

  useIsomorphicLayoutEffect(() => {
    barRefs.current.length = items.length
    if (rovingIndex < 0) setRovingKey(null)
    if (activeKey === null || activeIndex < 0) {
      if (activeKey !== null) setActiveKey(null)
      if (lastActive.current) {
        lastActive.current = null
        onActiveChange?.(null, null)
      }
      return
    }
    if (lastActive.current?.key === activeKey && lastActive.current.index === activeIndex) return
    lastActive.current = { key: activeKey, index: activeIndex }
    onActiveChange?.(items[activeIndex], activeIndex)
  }, [activeKey, activeIndex, rovingIndex, items, onActiveChange])

  const resolveStatusText = useCallback(
    (status) => statusLabels?.[status] ?? DEFAULT_STATUS_LABELS[status],
    [statusLabels],
  )

  const activeItem = items[activeIndex]
  let tooltipContent = null
  if (tooltip && activeItem) {
    if (activeItem.tooltip !== undefined) {
      tooltipContent = activeItem.tooltip
    } else if (tooltipRender) {
      tooltipContent = tooltipRender(activeItem, activeIndex)
    } else {
      const statusText = resolveStatusText(activeItem.status)
      const dotStyle = activeItem.color ? { '--animal-uptime-bar-color': activeItem.color } : undefined
      tooltipContent = el(
        'div',
        { className: 'animal-uptime-tip-default' },
        activeItem.label !== undefined &&
          activeItem.label !== null &&
          el('div', { className: 'animal-uptime-tip-label' }, activeItem.label),
        el(
          'div',
          { className: 'animal-uptime-tip-status' },
          el('span', {
            className: classNames('animal-uptime-tip-dot', !activeItem.color && STATUS_CLASS[activeItem.status]),
            style: dotStyle,
            'aria-hidden': true,
          }),
          el('span', null, statusText),
        ),
        activeItem.description !== undefined &&
          activeItem.description !== null &&
          el('div', { className: 'animal-uptime-tip-desc' }, activeItem.description),
      )
    }
  }

  const showTooltip =
    tooltip &&
    activeIndex >= 0 &&
    tooltipContent !== null &&
    tooltipContent !== undefined &&
    tooltipContent !== false &&
    tooltipContent !== ''

  useIsomorphicLayoutEffect(() => {
    if (!showTooltip) {
      setTipCoords((prev) => (prev === null ? prev : null))
      return
    }
    const wrap = wrapRef.current
    const bar = barRefs.current[activeIndex]
    const tip = tooltipRef.current
    if (!wrap || !bar || !tip) return

    const measure = () => {
      const wrapRect = wrap.getBoundingClientRect()
      const bounds = (wrap.closest('.probes') || wrap).getBoundingClientRect()
      const barRect = bar.getBoundingClientRect()
      const tipWidth = tip.offsetWidth
      if (wrapRect.width <= 0 || tipWidth <= 0) return

      const center = barRect.left - wrapRect.left + barRect.width / 2
      const minLeft = bounds.left - wrapRect.left
      const maxLeft = Math.max(minLeft, bounds.right - wrapRect.left - tipWidth)
      const left = Math.min(Math.max(center - tipWidth / 2, minLeft), maxLeft)
      const arrowMin = Math.min(ARROW_EDGE_INSET, tipWidth / 2)
      const arrowMax = Math.max(arrowMin, tipWidth - ARROW_EDGE_INSET)
      const arrowLeft = Math.min(Math.max(center - left, arrowMin), arrowMax)

      setTipCoords((prev) =>
        prev && prev.left === left && prev.arrowLeft === arrowLeft ? prev : { left, arrowLeft },
      )
    }
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(wrap)
    observer?.observe(tip)
    return () => observer?.disconnect()
  }, [showTooltip, activeIndex, items.length, activeItem, size])

  const moveFocus = (targetIndex) => {
    const clamped = Math.min(Math.max(targetIndex, 0), items.length - 1)
    focusDismissed.current = false
    barRefs.current[clamped]?.focus()
    setActiveKey(keys[clamped])
  }

  const handleKeyDown = (event, index) => {
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault()
        moveFocus(index + 1)
        break
      case 'ArrowLeft':
        event.preventDefault()
        moveFocus(index - 1)
        break
      case 'Home':
        event.preventDefault()
        moveFocus(0)
        break
      case 'End':
        event.preventDefault()
        moveFocus(items.length - 1)
        break
      case 'Escape':
        if (activeIndex >= 0) {
          event.preventDefault()
          focusDismissed.current = true
          setActiveKey(null)
        }
        break
      default:
        break
    }
  }

  const handleWrapBlur = (event) => {
    if (!wrapRef.current?.contains(event.relatedTarget)) {
      setActiveKey(null)
    }
  }

  const hasStart = startLabel !== undefined && startLabel !== null
  const hasSummary = summary !== undefined && summary !== null
  const hasEnd = endLabel !== undefined && endLabel !== null
  const hasFooter = hasStart || hasSummary || hasEnd

  const tipStyle = tipCoords
    ? {
        '--animal-uptime-tip-left': `${tipCoords.left}px`,
        '--animal-uptime-tip-transform': 'none',
        '--animal-uptime-arrow-left': `${tipCoords.arrowLeft}px`,
      }
    : undefined

  return el(
    'div',
    {
      className: classNames('animal-uptime-bar', className),
      style,
      role: 'group',
      'aria-label': ariaLabelledby ? ariaLabel : (ariaLabel ?? '运行状态记录'),
      'aria-labelledby': ariaLabelledby,
      ...rest,
    },
    items.length === 0
      ? el('div', { className: 'animal-uptime-empty' }, emptyText)
      : el(
          'div',
          {
            ref: wrapRef,
            className: 'animal-uptime-wrap',
            onMouseLeave: ({ currentTarget }) => {
              const hasFocus = currentTarget.contains(currentTarget.ownerDocument.activeElement)
              setActiveKey(hasFocus && !focusDismissed.current ? rovingKey : null)
            },
            onBlur: handleWrapBlur,
          },
          showTooltip &&
            el(
              'div',
              {
                ref: tooltipRef,
                id: tooltipId,
                role: 'tooltip',
                className: 'animal-uptime-tip',
                style: tipStyle,
              },
              tooltipContent,
            ),
          el(
            'div',
            {
              className: classNames('animal-uptime-track', SIZE_CLASS[size] || SIZE_CLASS.middle),
              style: { '--animal-uptime-count': items.length },
            },
            items.map((item, index) => {
              const statusText = resolveStatusText(item.status)
              const isActive = activeIndex === index
              const key = keys[index]
              const isSynced = !isActive && syncedKey !== null && key === syncedKey
              const delayMs =
                animated && items.length > 1 ? Math.round((MAX_STAGGER_MS * index) / (items.length - 1)) : 0
              const barStyle = {
                ...(item.color ? { '--animal-uptime-bar-color': item.color } : undefined),
                ...(animated ? { '--animal-uptime-delay': `${delayMs}ms` } : undefined),
              }

              return el('button', {
                key,
                ref: (node) => {
                  barRefs.current[index] = node
                },
                type: 'button',
                tabIndex: index === Math.max(0, rovingIndex) ? 0 : -1,
                className: classNames(
                  'animal-uptime-slot',
                  !item.color && STATUS_CLASS[item.status],
                  isActive && 'animal-uptime-slot-active',
                  isSynced && 'animal-uptime-slot-synced',
                  onItemClick && 'animal-uptime-slot-clickable',
                  animated && 'animal-uptime-slot-animated',
                ),
                style: barStyle,
                'aria-label': buildAriaLabel(item, index, statusText),
                'aria-describedby': isActive && showTooltip ? tooltipId : undefined,
                onMouseEnter: () => setActiveKey(key),
                onFocus: () => {
                  focusDismissed.current = false
                  setRovingKey(key)
                  setActiveKey(key)
                },
                onKeyDown: (event) => handleKeyDown(event, index),
                onClick: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  onItemClick?.(item, index)
                },
              })
            }),
          ),
        ),
    hasFooter &&
      el(
        'div',
        { className: 'animal-uptime-footer' },
        hasStart && el('span', { className: 'animal-uptime-footer-label' }, startLabel),
        hasStart && (hasSummary || hasEnd) && el('span', { className: 'animal-uptime-footer-rule', 'aria-hidden': true }),
        hasSummary && el('span', { className: 'animal-uptime-footer-summary' }, summary),
        hasSummary && hasEnd && el('span', { className: 'animal-uptime-footer-rule', 'aria-hidden': true }),
        hasEnd && el('span', { className: 'animal-uptime-footer-label' }, endLabel),
      ),
  )
}

UptimeBar.displayName = 'UptimeBar'
