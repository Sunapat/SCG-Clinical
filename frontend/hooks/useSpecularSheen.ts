import type { PointerEvent as ReactPointerEvent } from 'react'

/**
 * Updates CSS custom properties (--mx, --my) directly on the hovered glass surface
 * for GPU-composited specular reflections with zero React re-renders.
 */
export function handleSpecularMove(e: ReactPointerEvent<HTMLElement>): void {
  const rect = e.currentTarget.getBoundingClientRect()
  const x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100
  const y = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100
  e.currentTarget.style.setProperty('--mx', `${x.toFixed(1)}%`)
  e.currentTarget.style.setProperty('--my', `${y.toFixed(1)}%`)
}

export function handleSpecularLeave(e: ReactPointerEvent<HTMLElement>): void {
  e.currentTarget.style.removeProperty('--mx')
  e.currentTarget.style.removeProperty('--my')
}
