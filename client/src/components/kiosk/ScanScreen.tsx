import { useEffect, useRef, useState } from 'react'
import { speak } from '../../lib/speech'
import { useVitals } from '../../hooks/useVitals'
import { getSocket } from '../../hooks/useSocket'
import VitalCard from '../shared/VitalCard'
import type { GestureName } from '../../lib/gestures'
import { useGestureCooldown } from '../../hooks/useGestureCooldown'

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>
  onComplete: () => void
  currentGesture: GestureName
  sessionId: string | null
}

const SCAN_DURATION_MS = 30_000

export default function ScanScreen({ videoRef, onComplete, currentGesture, sessionId }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const displayVideoRef = useRef<HTMLVideoElement>(null)
  const [progress, setProgress] = useState(0)
  const [phase, setPhase] = useState<'warmup' | 'scanning' | 'done'>('warmup')
  const startTimeRef = useRef<number | null>(null)
  const emitIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const socket = getSocket()

  const { vitals } = useVitals(videoRef, canvasRef, phase === 'scanning')
  const vitalsRef = useRef(vitals)
  const gestureReady = useGestureCooldown(1500)

  useEffect(() => { vitalsRef.current = vitals }, [vitals])

  // Mirror stream to display video
  useEffect(() => {
    const mirror = () => {
      const display = displayVideoRef.current
      const src = videoRef.current?.srcObject
      if (!display || !src) return
      if (display.srcObject === src) return
      display.srcObject = src
      display.play().catch((err: Error) => {
        if (err.name === 'AbortError') {
          setTimeout(() => display.play().catch(() => {}), 200)
        }
      })
    }
    mirror()
    const t = setTimeout(mirror, 600)
    return () => clearTimeout(t)
  }, [videoRef])

  useEffect(() => {
    speak("Perfect. Please look directly at the camera and stay as still as possible. I'll let you know when we're done.")
    const warmup = setTimeout(() => {
      setPhase('scanning')
      startTimeRef.current = Date.now()
    }, 4000)
    return () => clearTimeout(warmup)
  }, [])

  useEffect(() => {
    if (gestureReady && currentGesture === 'Open_Palm' && phase === 'done') onComplete()
  }, [currentGesture, phase])

  // Emit vitals to server every 2s
  useEffect(() => {
    if (phase !== 'scanning' || !sessionId) return

    emitIntervalRef.current = setInterval(() => {
      const v = vitalsRef.current
      if (v.heartRate !== null || v.spo2 !== null || v.painScore !== null) {
        socket.emit('kiosk:vitals', {
          heartRate: v.heartRate ?? 0,
          spo2: v.spo2 ?? 0,
          painScore: v.painScore ?? 0,
        })
      }
    }, 2000)

    return () => {
      if (emitIntervalRef.current) clearInterval(emitIntervalRef.current)
    }
  }, [phase, sessionId])

  // Progress bar + auto-complete
  useEffect(() => {
    if (phase !== 'scanning') return

    const interval = setInterval(() => {
      const elapsed = Date.now() - (startTimeRef.current ?? Date.now())
      const pct = Math.min(100, (elapsed / SCAN_DURATION_MS) * 100)
      setProgress(pct)

      if (pct >= 100) {
        clearInterval(interval)
        setPhase('done')
        speak('Scan complete. Open your palm when you are ready to finish.')

        const canvas = canvasRef.current
        const video = videoRef.current
        if (canvas && video) {
          const ctx = canvas.getContext('2d')
          if (ctx) {
            canvas.width = video.videoWidth
            canvas.height = video.videoHeight
            ctx.drawImage(video, 0, 0)
            const frameBase64 = canvas.toDataURL('image/jpeg', 0.7).split(',')[1]
            socket.emit('kiosk:end_session', { frameBase64 })
          }
        } else {
          socket.emit('kiosk:end_session', {})
        }
      }
    }, 200)

    return () => clearInterval(interval)
  }, [phase])

  const hrStatus = vitals.heartRate ? (vitals.heartRate > 100 ? 'warning' : 'normal') : 'normal'
  const spo2Status = vitals.spo2 ? (vitals.spo2 < 94 ? 'critical' : 'normal') : 'normal'

  const secondsLeft = phase === 'scanning'
    ? Math.ceil(((100 - progress) / 100) * (SCAN_DURATION_MS / 1000))
    : 0

  return (
    <div className="flex flex-col h-full animate-fade-in">
      <canvas ref={canvasRef} className="hidden" />

      <div className="flex-1 flex gap-6 p-8">
        {/* Camera feed */}
        <div className="relative flex-1 rounded-2xl overflow-hidden bg-surface-1 border border-white/5">
          <video
            ref={displayVideoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover scale-x-[-1]"
          />

          {/* Face guide overlay — corner-marker style */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="relative w-44 h-60">
              {/* Corner markers */}
              <div className={`absolute top-0 left-0 w-6 h-6 border-l-2 border-t-2 rounded-tl transition-colors duration-500 ${vitals.faceDetected ? 'border-accent-cyan' : 'border-white/20'}`} />
              <div className={`absolute top-0 right-0 w-6 h-6 border-r-2 border-t-2 rounded-tr transition-colors duration-500 ${vitals.faceDetected ? 'border-accent-cyan' : 'border-white/20'}`} />
              <div className={`absolute bottom-0 left-0 w-6 h-6 border-l-2 border-b-2 rounded-bl transition-colors duration-500 ${vitals.faceDetected ? 'border-accent-cyan' : 'border-white/20'}`} />
              <div className={`absolute bottom-0 right-0 w-6 h-6 border-r-2 border-b-2 rounded-br transition-colors duration-500 ${vitals.faceDetected ? 'border-accent-cyan' : 'border-white/20'}`} />

              {/* Subtle face outline */}
              <div className={`absolute inset-0 rounded-[3rem] border transition-colors duration-500 ${
                vitals.faceDetected ? 'border-accent-cyan/20' : 'border-white/5 border-dashed'
              }`} />

              {/* Scan line — only while scanning */}
              {phase === 'scanning' && vitals.faceDetected && (
                <div className="absolute inset-0 overflow-hidden rounded-[3rem]">
                  <div
                    className="absolute left-0 right-0 h-px bg-gradient-to-r from-transparent via-accent-cyan/60 to-transparent animate-scan-line"
                    style={{ animationDuration: '2s' }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Phase badge */}
          <div className="absolute top-4 left-4">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs backdrop-blur-sm border ${
              phase === 'scanning' ? 'bg-accent-red/15 border-accent-red/25 text-accent-red' :
              phase === 'done'     ? 'bg-accent-green/15 border-accent-green/25 text-accent-green' :
              'bg-white/5 border-white/10 text-white/40'
            }`}>
              <div className={`w-1.5 h-1.5 rounded-full ${
                phase === 'scanning' ? 'bg-accent-red animate-pulse' :
                phase === 'done'     ? 'bg-accent-green' :
                'bg-white/30'
              }`} />
              {phase === 'warmup' ? 'Preparing…' : phase === 'scanning' ? 'Scanning' : 'Complete'}
            </div>
          </div>

          {/* Face not detected warning */}
          {!vitals.faceDetected && phase === 'scanning' && (
            <div className="absolute bottom-4 left-0 right-0 text-center animate-fade-in">
              <span className="text-white/60 text-sm bg-surface/80 px-4 py-2 rounded-full backdrop-blur-sm border border-white/5">
                Please center your face in the frame
              </span>
            </div>
          )}

          {/* Countdown overlay */}
          {phase === 'scanning' && (
            <div className="absolute top-4 right-4">
              <div className="px-3 py-1.5 rounded-lg bg-surface/60 backdrop-blur-sm border border-white/8 text-white/40 text-xs font-mono">
                {secondsLeft}s
              </div>
            </div>
          )}
        </div>

        {/* Vitals panel */}
        <div className="w-72 flex flex-col gap-4">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-1.5 h-1.5 rounded-full ${phase === 'scanning' ? 'bg-accent-cyan animate-pulse' : 'bg-white/20'}`} />
              <p className="text-white/30 text-xs uppercase tracking-widest">Live Vitals</p>
            </div>
            <div className="space-y-3">
              <VitalCard
                label="Heart Rate"
                value={vitals.heartRate}
                unit="BPM"
                color="cyan"
                status={hrStatus}
              />
              <VitalCard
                label="SpO₂"
                decimals={1}
                value={vitals.spo2}
                unit="%"
                color="green"
                status={spo2Status}
              />
            </div>
          </div>

          {/* Progress section */}
          <div className="mt-auto space-y-3">
            <div className="flex justify-between text-xs text-white/30">
              <span>Scan progress</span>
              <span>{Math.round(progress)}%</span>
            </div>

            {/* Segmented progress bar */}
            <div className="relative h-1.5 bg-white/5 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-accent-cyan/70 to-accent-cyan rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>

            {/* Phase hint */}
            {phase === 'warmup' && (
              <p className="text-white/25 text-xs text-center animate-fade-in">
                Warming up sensors…
              </p>
            )}
            {phase === 'scanning' && progress < 30 && (
              <p className="text-white/25 text-xs text-center animate-fade-in">
                Keep still for best results
              </p>
            )}
            {phase === 'done' && (
              <div className="text-center animate-slide-up">
                <p className="text-accent-green text-sm font-medium">Scan complete</p>
                <p className="text-white/30 text-xs mt-1">Open palm to finish</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
