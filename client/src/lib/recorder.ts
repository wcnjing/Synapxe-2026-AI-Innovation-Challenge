export interface RecorderControls {
  stop: () => void
}

/**
 * Requests a mic-only stream, records audio, detects silence, and calls
 * onComplete with the raw audio blob when the user stops speaking.
 */
export async function startRecording(
  onLevel: (level: number) => void,
  onComplete: (blob: Blob) => void,
  silenceMs = 2200
): Promise<RecorderControls> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  })

  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : 'audio/webm'

  const mediaRecorder = new MediaRecorder(stream, { mimeType })
  const chunks: Blob[] = []

  const audioCtx = new AudioContext()
  const analyser = audioCtx.createAnalyser()
  analyser.fftSize = 256
  audioCtx.createMediaStreamSource(stream).connect(analyser)

  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }

  mediaRecorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop())
    audioCtx.close()
    if (chunks.length > 0) onComplete(new Blob(chunks, { type: 'audio/webm' }))
  }

  mediaRecorder.start(100)

  const data = new Uint8Array(analyser.frequencyBinCount)
  let silenceTimer: ReturnType<typeof setTimeout> | null = null
  let active = true
  let hasSpeech = false
  const startTime = Date.now()

  const tick = () => {
    if (!active) return
    analyser.getByteFrequencyData(data)
    const avg = data.reduce((a, b) => a + b, 0) / data.length
    const level = Math.min(1, avg / 100)
    onLevel(level)

    const elapsed = Date.now() - startTime

    if (level > 0.08) {
      hasSpeech = true
      if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null }
    } else if (hasSpeech && elapsed > 800) {
      // Only auto-stop after we've heard something and had a short grace period
      if (!silenceTimer) {
        silenceTimer = setTimeout(() => { if (active) doStop() }, silenceMs)
      }
    }

    requestAnimationFrame(tick)
  }
  tick()

  const doStop = () => {
    if (!active) return
    active = false
    if (silenceTimer) clearTimeout(silenceTimer)
    if (mediaRecorder.state !== 'inactive') mediaRecorder.stop()
  }

  return { stop: doStop }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result as string
      resolve(result.split(',')[1])
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}
