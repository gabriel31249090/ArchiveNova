import type { KeyboardEvent } from 'react'

// Explicit horizontal movement also works in browsers that do not scroll a
// focused overflow region natively. Never intercept keys from nested controls.
export function handleHorizontalScroll(event: KeyboardEvent<HTMLDivElement>) {
  if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const region = event.currentTarget
  const maximum = region.scrollWidth - region.clientWidth
  if (maximum <= 1) return
  const step = Math.max(40, Math.min(120, Math.round(region.clientWidth / 3)))
  let target: number
  switch (event.key) {
    case 'ArrowLeft': target = region.scrollLeft - step; break
    case 'ArrowRight': target = region.scrollLeft + step; break
    case 'Home': target = 0; break
    case 'End': target = maximum; break
    default: return
  }
  event.preventDefault()
  region.scrollLeft = Math.max(0, Math.min(maximum, target))
}
