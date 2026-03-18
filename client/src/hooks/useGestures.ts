import { useEffect, useRef, useState, useCallback } from 'react'
import { initGestureRecognizer, detectGesture, type GestureName } from '../lib/gestures'

const GESTURE_HOLD_MS = 800 // hold gesture for 800ms to trigger
const GESTURE_COOLDOWN_MS = 1500

export function useGestures(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  enabled: boolean,
  onGesture: (gesture: GestureName) => void
) {
  const [currentGesture, setCurrentGesture] = useState<GestureName>('None')
  const [ready, setReady] = useState(false)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastGesture = useRef<GestureName>('None')
  const cooldownRef = useRef(false)
  const animFrameRef = useRef<number>(0)

  useEffect(() => {
    initGestureRecognizer().then(() => setReady(true)).catch(console.error)
  }, [])

  const loop = useCallback(() => {
    if (!videoRef.current || !enabled || !ready) {
      animFrameRef.current = requestAnimationFrame(loop)
      return
    }

    const gesture = detectGesture(videoRef.current)
    setCurrentGesture(gesture)

    if (gesture !== 'None' && gesture !== lastGesture.current) {
      lastGesture.current = gesture
      if (holdTimer.current) clearTimeout(holdTimer.current)

      holdTimer.current = setTimeout(() => {
        if (!cooldownRef.current) {
          cooldownRef.current = true
          onGesture(gesture)
          setTimeout(() => { cooldownRef.current = false }, GESTURE_COOLDOWN_MS)
        }
      }, GESTURE_HOLD_MS)
    } else if (gesture === 'None') {
      lastGesture.current = 'None'
      if (holdTimer.current) clearTimeout(holdTimer.current)
    }

    animFrameRef.current = requestAnimationFrame(loop)
  }, [videoRef, enabled, ready, onGesture])

  useEffect(() => {
    if (!enabled) return
    animFrameRef.current = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(animFrameRef.current)
      if (holdTimer.current) clearTimeout(holdTimer.current)
    }
  }, [loop, enabled])

  return { currentGesture, gestureReady: ready }
}
