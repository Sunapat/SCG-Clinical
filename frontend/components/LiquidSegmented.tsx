import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'

export interface LiquidOption<T extends string> {
  value: T
  label: ReactNode
  ariaLabel?: string
}

interface LiquidSegmentedProps<T extends string> {
  options: LiquidOption<T>[]
  value: T
  onChange: (next: T) => void
  disabled?: boolean
  size?: 'sm' | 'md'
  fullWidth?: boolean
  prefixIcon?: ReactNode
  className?: string
  ariaLabel?: string
}

interface LensRect {
  left: number
  width: number
}

/**
 * Glass-style draggable Segmented Control.
 * Supports both normal clicks and press-and-drag across options with a magnifying,
 * crystal-clear glass lens that snaps into place with spring physics.
 */
export default function LiquidSegmented<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  size = 'md',
  fullWidth = false,
  prefixIcon,
  className = '',
  ariaLabel,
}: LiquidSegmentedProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([])

  const [lens, setLens] = useState<LensRect | null>(null)
  const [dragging, setDragging] = useState(false)
  const [dragLeft, setDragLeft] = useState(0)
  const [previewIdx, setPreviewIdx] = useState<number | null>(null)

  const dragMetaRef = useRef<{
    active: boolean
    moved: boolean
    pointerId: number
    startX: number
    grabOffsetX: number
    lensWidth: number
    minLeft: number
    maxLeft: number
    rects: LensRect[]
    hoveredIndex: number
  } | null>(null)

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  const measureRects = useCallback((): LensRect[] => {
    const track = trackRef.current
    if (!track) return []
    const trackRect = track.getBoundingClientRect()
    return options.map((_, i) => {
      const btn = btnRefs.current[i]
      if (!btn) return { left: 0, width: 0 }
      const r = btn.getBoundingClientRect()
      return {
        left: r.left - trackRect.left,
        width: r.width,
      }
    })
  }, [options])

  const syncLens = useCallback(() => {
    const rects = measureRects()
    const target = rects[activeIndex]
    if (target && target.width > 0) {
      setLens(target)
    }
  }, [measureRects, activeIndex])

  useLayoutEffect(() => {
    syncLens()
  }, [syncLens, value, options.length])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const ro = new ResizeObserver(() => syncLens())
    ro.observe(track)
    return () => ro.disconnect()
  }, [syncLens])

  const findNearestIndex = (centerX: number, rects: LensRect[]): number => {
    let bestIdx = 0
    let bestDist = Number.POSITIVE_INFINITY
    rects.forEach((r, idx) => {
      const mid = r.left + r.width / 2
      const d = Math.abs(centerX - mid)
      if (d < bestDist) {
        bestDist = d
        bestIdx = idx
      }
    })
    return bestIdx
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return
    const track = trackRef.current
    if (!track) return
    const rects = measureRects()
    if (rects.length === 0) return

    const trackRect = track.getBoundingClientRect()
    const pointerX = e.clientX - trackRect.left
    const currentRect = rects[activeIndex] ?? rects[0]
    const minLeft = rects[0].left
    const lastRect = rects[rects.length - 1]
    const maxLeft = lastRect.left + lastRect.width - currentRect.width

    // If user grabs inside the current pill, keep exact grab offset; otherwise center pill on pointer when dragging starts
    const insideCurrent = pointerX >= currentRect.left && pointerX <= currentRect.left + currentRect.width
    const grabOffsetX = insideCurrent ? pointerX - currentRect.left : currentRect.width / 2

    dragMetaRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      grabOffsetX,
      lensWidth: currentRect.width,
      minLeft,
      maxLeft: Math.max(minLeft, maxLeft),
      rects,
      hoveredIndex: activeIndex,
    }
  }

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const meta = dragMetaRef.current
    const track = trackRef.current
    if (!meta || !meta.active || !track) return

    const dx = Math.abs(e.clientX - meta.startX)
    if (!meta.moved && dx > 4) {
      meta.moved = true
      setDragging(true)
      try {
        track.setPointerCapture(meta.pointerId)
      } catch {
        // ignore if unsupported
      }
    }

    if (!meta.moved) return

    const trackRect = track.getBoundingClientRect()
    const pointerX = e.clientX - trackRect.left
    const clampedLeft = Math.max(meta.minLeft, Math.min(meta.maxLeft, pointerX - meta.grabOffsetX))
    const nearest = findNearestIndex(clampedLeft + meta.lensWidth / 2, meta.rects)

    meta.hoveredIndex = nearest
    setDragLeft(clampedLeft)
    setPreviewIdx(nearest)
  }

  const finishDrag = (commit: boolean) => {
    const meta = dragMetaRef.current
    const track = trackRef.current
    if (!meta) return
    dragMetaRef.current = null

    if (meta.moved && track) {
      try {
        if (track.hasPointerCapture(meta.pointerId)) {
          track.releasePointerCapture(meta.pointerId)
        }
      } catch {
        // ignore
      }
      if (commit) {
        const chosen = options[meta.hoveredIndex]
        if (chosen && chosen.value !== value) {
          onChange(chosen.value)
        }
      }
    }

    setDragging(false)
    setPreviewIdx(null)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      const next = (activeIndex + 1) % options.length
      onChange(options[next].value)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      const prev = (activeIndex - 1 + options.length) % options.length
      onChange(options[prev].value)
    }
  }

  const shownIdx = previewIdx ?? activeIndex
  const lensStyle = lens
    ? {
        width: `${(dragging && previewIdx !== null ? (dragMetaRef.current?.rects[previewIdx]?.width ?? lens.width) : lens.width).toFixed(1)}px`,
        transform: `translate3d(${(dragging ? dragLeft : lens.left).toFixed(1)}px, 0, 0)`,
      }
    : undefined

  return (
    <div
      ref={trackRef}
      role="radiogroup"
      aria-label={ariaLabel}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => finishDrag(true)}
      onPointerCancel={() => finishDrag(false)}
      className={[
        'liquid-seg',
        `liquid-seg-${size}`,
        fullWidth ? 'liquid-seg-full' : '',
        dragging ? 'is-dragging' : '',
        disabled ? 'is-disabled' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {prefixIcon && <span className="liquid-seg-prefix">{prefixIcon}</span>}

      {lens && <span className="liquid-seg-lens" style={lensStyle} aria-hidden="true" />}

      {options.map((opt, idx) => {
        const isSelected = idx === shownIdx
        return (
          <button
            key={opt.value}
            ref={(el) => {
              btnRefs.current[idx] = el
            }}
            type="button"
            role="radio"
            aria-checked={opt.value === value}
            aria-label={opt.ariaLabel}
            disabled={disabled}
            tabIndex={-1}
            className={`liquid-seg-btn ${isSelected ? 'active' : ''}`}
            onClick={() => {
              if (!disabled && opt.value !== value) {
                onChange(opt.value)
              }
            }}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
