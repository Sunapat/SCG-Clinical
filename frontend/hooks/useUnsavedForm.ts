import { useCallback, useEffect, useRef } from 'react'
import { useFeedback } from '../context/FeedbackContext'

// For explicit in-app navigation and full-page unloads. Do not intercept browser history.
export function useUnsavedForm(enabled = true) {
  const { setUnsavedGuard } = useFeedback()
  const dirty = useRef(false)
  const markDirty = useCallback(() => { if (enabled) dirty.current = true }, [enabled])
  const clearDirty = useCallback(() => { dirty.current = false }, [])
  useEffect(() => {
    if (!enabled) return
    setUnsavedGuard(() => dirty.current)
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => { setUnsavedGuard(null); window.removeEventListener('beforeunload', beforeUnload) }
  }, [enabled, setUnsavedGuard])
  return { markDirty, clearDirty }
}
