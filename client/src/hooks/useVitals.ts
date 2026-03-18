import { useEffect, useRef, useState, useCallback } from 'react'
import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from '@mediapipe/tasks-vision'
import { pushFrame, estimateHeartRate, estimateSpO2, resetRppg } from '../lib/rppg'

export interface Vitals {
  heartRate: number | null
  spo2: number | null
  painScore: number | null
  faceDetected: boolean
}

let faceLandmarker: FaceLandmarker | null = null
let lastDetectTime = -1
const MIN_DETECT_INTERVAL_MS = 33

async function initFaceLandmarker() {
  if (faceLandmarker) return
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  )
  faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      delegate: 'GPU',
    },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
  })
}

function computePainScore(result: FaceLandmarkerResult): number {
  if (!result.faceBlendshapes || result.faceBlendshapes.length === 0) return 0

  const shapes = result.faceBlendshapes[0].categories
  const get = (name: string) => shapes.find((c) => c.categoryName === name)?.score ?? 0

  const THRESHOLD = 0.25

  // Smile detection — if the patient is smiling, suppress pain indicators
  // mouthSmile and cheekSquint both rise strongly during genuine smiles
  const smileScore = (get('mouthSmileLeft') + get('mouthSmileRight')) / 2
  const cheekRaise = (get('cheekSquintLeft') + get('cheekSquintRight')) / 2
  const isSmiling = smileScore > 0.35 || (smileScore > 0.2 && cheekRaise > 0.2)

  // If clearly smiling, return 0 — smile contaminates every pain indicator
  if (isSmiling) return 0

  const browLower   = Math.max(0, ((get('browDownLeft')    + get('browDownRight'))   / 2) - THRESHOLD)
  const eyeSquint   = Math.max(0, ((get('eyeSquintLeft')   + get('eyeSquintRight'))  / 2) - THRESHOLD)
  const noseWrinkle = Math.max(0, ((get('noseSneerLeft')   + get('noseSneerRight'))  / 2) - THRESHOLD)
  // mouthStretch alone (no smile) indicates grimacing — keep it
  const mouthStretch = Math.max(0, ((get('mouthStretchLeft') + get('mouthStretchRight')) / 2) - THRESHOLD)
  // jawOpen only during distress, not talking/smiling
  const jawOpen = Math.max(0, get('jawOpen') - 0.35)

  // Partial smile dampener — smile score 0–0.35 gradually reduces the raw score
  const smileDampen = Math.max(0, 1 - (smileScore / 0.35) * 0.7)

  const raw = (browLower * 2.5 + eyeSquint * 2 + noseWrinkle * 2.5 + mouthStretch * 2 + jawOpen * 1) * smileDampen
  const score = Math.min(10, raw * 12)
  return Math.round(score * 10) / 10
}

export function useVitals(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  active: boolean
) {
  const [vitals, setVitals] = useState<Vitals>({
    heartRate: null,
    spo2: null,
    painScore: null,
    faceDetected: false,
  })
  const [ready, setReady] = useState(false)
  const animFrameRef = useRef<number>(0)

  useEffect(() => {
    initFaceLandmarker().then(() => setReady(true)).catch(console.error)
  }, [])

  useEffect(() => {
    if (!active) resetRppg()
  }, [active])

  const loop = useCallback(() => {
    const video = videoRef.current
    const canvas = canvasRef.current

    if (!video || !canvas || !faceLandmarker || !ready || !active) {
      animFrameRef.current = requestAnimationFrame(loop)
      return
    }

    // Time-based throttle — same fix as gesture detection
    const now = performance.now()
    if (now - lastDetectTime < MIN_DETECT_INTERVAL_MS) {
      animFrameRef.current = requestAnimationFrame(loop)
      return
    }
    if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
      animFrameRef.current = requestAnimationFrame(loop)
      return
    }
    lastDetectTime = now

    // Draw frame to canvas
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (ctx) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)
    }

    const result = faceLandmarker.detectForVideo(video, now)
    const detected = result.faceLandmarks.length > 0

    if (detected) {
      const lm = result.faceLandmarks[0]
      const xs = lm.map((p) => p.x * canvas.width)
      const ys = lm.map((p) => p.y * canvas.height)
      const x = Math.floor(Math.min(...xs))
      const y = Math.floor(Math.min(...ys))
      const w = Math.ceil(Math.max(...xs) - x)
      const h = Math.ceil(Math.max(...ys) - y)

      pushFrame(canvas, { x, y, width: w, height: h })

      const hr = estimateHeartRate()
      const spo2 = estimateSpO2()
      const pain = computePainScore(result)

      setVitals({ heartRate: hr, spo2, painScore: pain, faceDetected: true })
    } else {
      setVitals((prev) => ({ ...prev, faceDetected: false }))
    }

    animFrameRef.current = requestAnimationFrame(loop)
  }, [videoRef, canvasRef, ready, active])

  useEffect(() => {
    if (!active) return
    animFrameRef.current = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(animFrameRef.current)
  }, [loop, active])

  return { vitals, vitalsReady: ready }
}
