import { useEffect, useRef, useState } from 'react'
import { speak } from '../../lib/speech'
import { startRecording, blobToBase64, type RecorderControls } from '../../lib/recorder'
import type { GestureName } from '../../lib/gestures'
import GestureIndicator from '../shared/GestureIndicator'
import { getSocket } from '../../hooks/useSocket'
import { useGestureCooldown } from '../../hooks/useGestureCooldown'

interface Message {
  role: 'assistant' | 'user'
  text: string
}

type Language = 'en' | 'zh' | 'ms' | 'ta'

const SPEECH_LANG: Record<Language, string> = {
  en: 'en-US', zh: 'zh-CN', ms: 'ms-MY', ta: 'ta-IN',
}

const OPENING_MSG: Record<Language, string> = {
  en: "Hello! I'm here to help before the nurse sees you. What brings you in today?",
  zh: '您好！我会在护士见您之前帮助您。请问今天您有什么不适？',
  ms: 'Halo! Saya di sini untuk membantu anda sebelum jururawat berjumpa anda. Apa yang membawa anda ke sini hari ini?',
  ta: 'வணக்கம்! செவிலியர் உங்களை சந்திப்பதற்கு முன்பு நான் உங்களுக்கு உதவுவேன். இன்று உங்களுக்கு என்ன பிரச்சனை?',
}

interface Props {
  onComplete: () => void
  currentGesture: GestureName
  language: Language
}

type ListeningState = 'idle' | 'listening' | 'transcribing' | 'thinking'

const WARN_BELOW   = 3
const PARTIAL_BELOW = 6

export default function ChatScreen({ onComplete, currentGesture, language }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [listeningState, setListeningState] = useState<ListeningState>('idle')
  const [audioLevel, setAudioLevel] = useState(0)
  const [intakeReady, setIntakeReady] = useState(false)
  const [showWarning, setShowWarning] = useState(false)
  const patientCountRef = useRef(0)
  const recorderRef = useRef<RecorderControls | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const socket = getSocket()
  const gestureReady = useGestureCooldown(1500)
  const speechLang = SPEECH_LANG[language]

  useEffect(() => {
    const opening = OPENING_MSG[language]
    setMessages([{ role: 'assistant', text: opening }])
    setTimeout(() => speak(opening, () => {}, speechLang), 400)

    socket.on('kiosk:intake_reply', ({ text }: { text: string }) => {
      setMessages((prev) => [...prev, { role: 'assistant', text }])
      setListeningState('idle')
      speak(text, () => {}, speechLang)
    })

    socket.on('kiosk:intake_ready', () => setIntakeReady(true))

    return () => {
      socket.off('kiosk:intake_reply')
      socket.off('kiosk:intake_ready')
      recorderRef.current?.stop()
    }
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!gestureReady) return

    if (currentGesture === 'Open_Palm' && listeningState === 'idle' && !showWarning) {
      startVoiceInput()
    }

    if (currentGesture === 'Closed_Fist') {
      if (listeningState === 'listening') {
        recorderRef.current?.stop()   // triggers onComplete → transcribe
        recorderRef.current = null
      } else if (showWarning) {
        setShowWarning(false)
        speak('No problem, take your time.', () => {}, speechLang)
      }
    }

    if (currentGesture === 'Thumb_Up') {
      const count = patientCountRef.current
      if (showWarning) {
        recorderRef.current?.stop()
        onComplete()
      } else if (count < WARN_BELOW) {
        recorderRef.current?.stop()
        recorderRef.current = null
        setListeningState('idle')
        setShowWarning(true)
        speak(
          'Are you sure? The nurse will have very limited information. Show thumbs up again to confirm, or a fist to continue the interview.',
          () => {},
          speechLang
        )
      } else {
        recorderRef.current?.stop()
        onComplete()
      }
    }
  }, [currentGesture, gestureReady])

  async function startVoiceInput() {
    try {
      setListeningState('listening')
      setAudioLevel(0)
      const recorder = await startRecording(
        (level) => setAudioLevel(level),
        async (blob) => {
          recorderRef.current = null
          setAudioLevel(0)
          setListeningState('transcribing')
          try {
            const base64 = await blobToBase64(blob)
            const res = await fetch('/api/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audio: base64, language }),
            })
            const { text } = await res.json()
            if (text?.trim()) {
              patientCountRef.current += 1
              setMessages((prev) => [...prev, { role: 'user', text: text.trim() }])
              setListeningState('thinking')
              socket.emit('kiosk:intake_message', { text: text.trim() })
            } else {
              setListeningState('idle')
            }
          } catch {
            setListeningState('idle')
          }
        }
      )
      recorderRef.current = recorder
    } catch (err) {
      console.error('[Recorder] Failed to start:', err)
      setListeningState('idle')
    }
  }

  const count = patientCountRef.current

  const hintText =
    showWarning               ? 'Thumbs up to confirm skip · Fist to continue' :
    intakeReady               ? 'Intake complete — show thumbs up to proceed' :
    listeningState === 'listening'    ? 'Listening… fist to submit early' :
    listeningState === 'transcribing' ? 'Transcribing your response…' :
    listeningState === 'thinking'     ? 'Processing your response…' :
    count >= WARN_BELOW       ? 'Open palm to speak · Thumb up to proceed' :
    'Open palm to speak · Thumb up to skip'

  return (
    <div className="flex flex-col h-full animate-fade-in">
      {/* Header */}
      <div className="px-8 pt-6 pb-4 border-b border-white/5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-8 h-8 rounded-lg bg-accent-cyan/10 border border-accent-cyan/20 flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-accent-cyan" />
              </div>
              {listeningState !== 'idle' && (
                <div className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-surface bg-accent-red animate-pulse" />
              )}
            </div>
            <div>
              <p className="text-white text-sm font-medium">Intake Assistant</p>
              <p className="text-white/30 text-xs">Pre-triage clinical interview</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Progress pills */}
            <div className="flex items-center gap-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className={`h-1 rounded-full transition-all duration-300 ${
                  i < count
                    ? intakeReady ? 'w-4 bg-accent-green' : 'w-4 bg-accent-cyan'
                    : 'w-2 bg-white/10'
                }`} />
              ))}
            </div>

            {/* Live audio level waveform */}
            {listeningState === 'listening' && (
              <div className="flex items-end gap-0.5 h-5 animate-fade-in">
                {[0.3, 0.6, 1, 0.8, 1, 0.7, 0.9, 0.5, 0.3].map((base, i) => (
                  <div
                    key={i}
                    className="w-1 bg-accent-red rounded-full transition-all duration-75"
                    style={{ height: `${Math.max(3, audioLevel * base * 20)}px` }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-8 py-6 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end animate-slide-left' : 'justify-start animate-slide-right'}`}>
            {msg.role === 'assistant' && (
              <div className="w-6 h-6 rounded-full bg-accent-cyan/10 border border-accent-cyan/20 flex items-center justify-center mr-2 mt-1 flex-shrink-0">
                <div className="w-1.5 h-1.5 rounded-full bg-accent-cyan/70" />
              </div>
            )}
            <div className={`max-w-[72%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
              msg.role === 'user'
                ? 'bg-accent-cyan/10 border border-accent-cyan/20 text-white rounded-tr-sm'
                : 'bg-surface-2 border border-white/5 text-white/80 rounded-tl-sm'
            }`}>
              {msg.text}
            </div>
          </div>
        ))}

        {/* Transcribing indicator */}
        {listeningState === 'transcribing' && (
          <div className="flex justify-end animate-fade-in">
            <div className="px-4 py-3 rounded-2xl rounded-tr-sm text-sm bg-accent-cyan/5 border border-accent-cyan/15 text-white/40 italic flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-accent-cyan animate-pulse" />
              Transcribing…
            </div>
          </div>
        )}

        {/* Thinking indicator */}
        {listeningState === 'thinking' && (
          <div className="flex justify-start animate-fade-in">
            <div className="w-6 h-6 rounded-full bg-accent-cyan/10 border border-accent-cyan/20 flex items-center justify-center mr-2 mt-1 flex-shrink-0">
              <div className="w-1.5 h-1.5 rounded-full bg-accent-cyan/70" />
            </div>
            <div className="bg-surface-2 border border-white/5 px-4 py-3 rounded-2xl rounded-tl-sm">
              <div className="flex gap-1.5 items-center h-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce"
                    style={{ animationDelay: `${i * 0.18}s` }} />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Intake complete banner */}
        {intakeReady && !showWarning && (
          <div className="flex justify-center animate-fade-in">
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-accent-green/10 border border-accent-green/25 text-accent-green text-xs">
              <div className="w-1.5 h-1.5 rounded-full bg-accent-green" />
              Intake complete — show thumbs up to proceed
            </div>
          </div>
        )}
      </div>

      {/* Warning banner */}
      {showWarning && (
        <div className="mx-8 mb-4 px-4 py-3 rounded-xl bg-accent-amber/10 border border-accent-amber/25 animate-fade-in">
          <p className="text-accent-amber text-sm font-medium mb-0.5">Skip intake?</p>
          <p className="text-accent-amber/70 text-xs">
            The nurse will have limited information. Thumbs up to confirm, or fist to continue.
          </p>
        </div>
      )}

      {/* Status bar */}
      <div className="px-8 pb-6 pt-4 border-t border-white/5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`w-2.5 h-2.5 rounded-full transition-colors duration-300 ${
              showWarning                       ? 'bg-accent-amber animate-pulse' :
              intakeReady                       ? 'bg-accent-green' :
              listeningState === 'listening'    ? 'bg-accent-red animate-pulse' :
              listeningState === 'transcribing' ? 'bg-accent-cyan animate-pulse' :
              listeningState === 'thinking'     ? 'bg-accent-amber animate-pulse' :
              'bg-white/15'
            }`} />
            <span className={`text-sm transition-colors ${
              showWarning ? 'text-accent-amber' : intakeReady ? 'text-accent-green' : 'text-white/40'
            }`}>
              {hintText}
            </span>
          </div>
          <GestureIndicator current={currentGesture} />
        </div>
      </div>
    </div>
  )
}
