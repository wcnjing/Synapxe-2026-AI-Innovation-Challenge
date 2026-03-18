import { useCallback, useEffect, useRef, useState } from 'react'
import { useGestures } from '../hooks/useGestures'
import { getSocket } from '../hooks/useSocket'
import WelcomeScreen, { type Language } from '../components/kiosk/WelcomeScreen'
import ChatScreen from '../components/kiosk/ChatScreen'
import ScanScreen from '../components/kiosk/ScanScreen'
import DoneScreen from '../components/kiosk/DoneScreen'
import type { GestureName } from '../lib/gestures'

type KioskStep = 'welcome' | 'chat' | 'scan' | 'done'

export default function KioskPage() {
  const [step, setStep] = useState<KioskStep>('welcome')
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [language, setLanguage] = useState<Language>('en')
  const videoRef = useRef<HTMLVideoElement>(null)
  const keepaliveCanvasRef = useRef<HTMLCanvasElement>(null)
  const socket = getSocket()

  // Gesture detection runs on the same video feed, always on
  const handleGesture = useCallback((gesture: GestureName) => {
    // individual screens handle their own gesture responses
    console.log('Gesture:', gesture)
  }, [])

  const { currentGesture, gestureReady } = useGestures(videoRef, true, handleGesture)

  // Start camera
  useEffect(() => {
    navigator.mediaDevices
      .getUserMedia({ video: { width: 1280, height: 720, facingMode: 'user' } })
      .then((stream) => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play().catch((err) => { if (err.name !== 'AbortError') console.error(err) })
        }
      })
      .catch(console.error)

    return () => {
      const stream = videoRef.current?.srcObject as MediaStream | null
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  // Keepalive: draw video to a tiny canvas every 200ms so Chrome doesn't
  // throttle or drop the off-screen stream during non-scan screens
  useEffect(() => {
    const id = setInterval(() => {
      const video = videoRef.current
      const canvas = keepaliveCanvasRef.current
      if (!video || !canvas || video.readyState < 2) return
      const ctx = canvas.getContext('2d')
      ctx?.drawImage(video, 0, 0, 4, 4)
    }, 200)
    return () => clearInterval(id)
  }, [])

  function startSession(lang: Language) {
    setLanguage(lang)
    socket.emit('kiosk:start_session', { language: lang })
    socket.once('kiosk:session_created', ({ sessionId }: { sessionId: string }) => {
      setSessionId(sessionId)
    })
    setStep('chat')
  }

  function restart() {
    setStep('welcome')
    setSessionId(null)
    setLanguage('en')
  }

  return (
    <div className="h-screen w-screen bg-surface flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-8 py-3.5 border-b border-white/5 bg-surface-1/40 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-accent-cyan/10 border border-accent-cyan/20 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-accent-cyan" />
          </div>
          <span className="text-white font-medium text-sm tracking-tight">ClinicAI</span>
        </div>

        {/* Step breadcrumb */}
        <div className="flex items-center gap-1">
          {(['welcome', 'chat', 'scan', 'done'] as const).map((s, i) => {
            const stepIndex = ['welcome', 'chat', 'scan', 'done'].indexOf(step)
            const done = i < stepIndex
            const active = i === stepIndex
            const labels = ['Welcome', 'Intake', 'Scan', 'Done']
            return (
              <div key={s} className="flex items-center gap-1">
                <div className={`flex items-center gap-1.5 px-2 py-1 rounded-md transition-all duration-300 ${
                  active ? 'text-accent-cyan' : done ? 'text-white/30' : 'text-white/15'
                }`}>
                  <div className={`w-1.5 h-1.5 rounded-full transition-all ${
                    active ? 'bg-accent-cyan' : done ? 'bg-white/30' : 'bg-white/10'
                  }`} />
                  <span className="text-xs">{labels[i]}</span>
                </div>
                {i < 3 && <span className="text-white/10 text-xs">/</span>}
              </div>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className={`w-1.5 h-1.5 rounded-full transition-colors ${gestureReady ? 'bg-accent-green animate-pulse' : 'bg-white/20'}`} />
          <span className="text-white/30 text-xs">
            {gestureReady ? 'Gesture ready' : 'Initializing…'}
          </span>
        </div>
      </div>

      {/* Off-screen video — must NOT be display:none */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        style={{ position: 'fixed', left: '-9999px', top: 0, width: '320px', height: '240px' }}
      />
      {/* Keepalive canvas — 4x4px draw loop prevents Chrome throttling the stream */}
      <canvas
        ref={keepaliveCanvasRef}
        width={4}
        height={4}
        style={{ position: 'fixed', left: '-9999px', top: 0 }}
      />

      {/* Screens */}
      <div className="flex-1 overflow-hidden relative">
        {step === 'welcome' && (
          <WelcomeScreen onNext={startSession} currentGesture={currentGesture} />
        )}
        {step === 'chat' && (
          <ChatScreen onComplete={() => setStep('scan')} currentGesture={currentGesture} language={language} />
        )}
        {step === 'scan' && (
          <ScanScreen
            videoRef={videoRef}
            onComplete={() => setStep('done')}
            currentGesture={currentGesture}
            sessionId={sessionId}
          />
        )}
        {step === 'done' && <DoneScreen onRestart={restart} sessionId={sessionId} />}
      </div>
    </div>
  )
}
