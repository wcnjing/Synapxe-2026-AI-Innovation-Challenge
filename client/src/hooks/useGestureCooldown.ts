import { useEffect, useRef, useState } from 'react'

/**
 * Returns false for the first `delayMs` after mount, then true.
 * Prevents carry-over gestures from the previous screen triggering immediately.
 */
export function useGestureCooldown(delayMs = 1500): boolean {
  const [ready, setReady] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    timerRef.current = setTimeout(() => setReady(true), delayMs)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [delayMs])

  return ready
}
