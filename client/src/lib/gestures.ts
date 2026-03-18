import { GestureRecognizer, FilesetResolver, type GestureRecognizerResult } from '@mediapipe/tasks-vision'

export type GestureName = 'Open_Palm' | 'Closed_Fist' | 'Thumb_Up' | 'Pointing_Up' | 'Victory' | 'None'

let recognizer: GestureRecognizer | null = null
let lastDetectTime = -1
const MIN_DETECT_INTERVAL_MS = 33 // ~30fps cap

export async function initGestureRecognizer(): Promise<void> {
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  )

  try {
    recognizer = await GestureRecognizer.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
    })
    console.log('[Gestures] Loaded with GPU delegate')
  } catch {
    console.warn('[Gestures] GPU failed, falling back to CPU')
    recognizer = await GestureRecognizer.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
    })
    console.log('[Gestures] Loaded with CPU delegate')
  }
}

export function detectGesture(video: HTMLVideoElement): GestureName {
  if (!recognizer) return 'None'
  if (!video.videoWidth || !video.videoHeight) return 'None'
  if (video.readyState < 2) return 'None' // not enough data yet

  // Time-based dedup instead of currentTime (more reliable for off-screen video)
  const now = performance.now()
  if (now - lastDetectTime < MIN_DETECT_INTERVAL_MS) return 'None'
  lastDetectTime = now

  let result: GestureRecognizerResult
  try {
    result = recognizer.recognizeForVideo(video, now)
  } catch (e) {
    console.warn('[Gestures] recognizeForVideo error:', e)
    return 'None'
  }

  if (!result.gestures || result.gestures.length === 0) return 'None'
  const top = result.gestures[0][0]

  console.log('[Gestures] detected:', top.categoryName, top.score.toFixed(2))

  if (top.score < 0.6) return 'None'
  return (top.categoryName as GestureName) ?? 'None'
}

export function disposeGestureRecognizer(): void {
  recognizer?.close()
  recognizer = null
}
