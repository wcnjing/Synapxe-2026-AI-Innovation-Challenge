import { useEffect, useState } from 'react'
import { Hand } from 'lucide-react'
import { speak } from '../../lib/speech'
import type { GestureName } from '../../lib/gestures'
import GestureIndicator from '../shared/GestureIndicator'
import { useGestureCooldown } from '../../hooks/useGestureCooldown'

export type Language = 'en' | 'zh' | 'ms' | 'ta'

const LANGUAGES: { code: Language; label: string; native: string; speechLang: string }[] = [
  { code: 'en', label: 'English',  native: 'English',  speechLang: 'en-US' },
  { code: 'zh', label: 'Chinese',  native: '中文',      speechLang: 'zh-CN' },
  { code: 'ms', label: 'Malay',    native: 'Melayu',   speechLang: 'ms-MY' },
  { code: 'ta', label: 'Tamil',    native: 'தமிழ்',    speechLang: 'ta-IN' },
]

const WELCOME_MSG: Record<Language, string> = {
  en: 'Welcome to ClinicAI. I will assist you before the nurse sees you. Show an open palm to begin.',
  zh: '欢迎使用 ClinicAI。我将在护士见您之前为您服务。请张开手掌开始。',
  ms: 'Selamat datang ke ClinicAI. Saya akan membantu anda sebelum jururawat melihat anda. Tunjukkan tapak tangan terbuka untuk bermula.',
  ta: 'ClinicAI-க்கு வரவேற்கிறோம். செவிலியர் உங்களை சந்திப்பதற்கு முன்பு நான் உதவுவேன். தொடங்க திறந்த உள்ளங்கையை காட்டுங்கள்.',
}

interface Props {
  onNext: (language: Language) => void
  currentGesture: GestureName
}

export default function WelcomeScreen({ onNext, currentGesture }: Props) {
  const [langIndex, setLangIndex] = useState(0)
  const language = LANGUAGES[langIndex].code
  const gestureReady = useGestureCooldown(1000)

  useEffect(() => {
    const lang = LANGUAGES[langIndex]
    const t = setTimeout(() => speak(WELCOME_MSG[lang.code], undefined, lang.speechLang), 600)
    return () => clearTimeout(t)
  }, [langIndex])

  useEffect(() => {
    if (!gestureReady) return
    if (currentGesture === 'Open_Palm') onNext(language)
    if (currentGesture === 'Thumb_Up') {
      setLangIndex((i) => (i + 1) % LANGUAGES.length)
    }
    if (currentGesture === 'Closed_Fist') {
      setLangIndex((i) => (i - 1 + LANGUAGES.length) % LANGUAGES.length)
    }
  }, [currentGesture, gestureReady])

  return (
    <div className="relative flex flex-col items-center justify-center h-full gap-8 animate-fade-in px-8 overflow-hidden">
      <div className="absolute inset-0 bg-grid opacity-60 pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full bg-accent-cyan/5 blur-3xl pointer-events-none" />

      {/* Hero */}
      <div className="relative text-center z-10">
        <div className="relative mx-auto mb-8 w-24 h-24">
          <div className="w-24 h-24 rounded-3xl bg-accent-cyan/8 border border-accent-cyan/20 flex items-center justify-center glow-cyan">
            <Hand className="w-14 h-14 text-accent-cyan/80" strokeWidth={1.2} />
          </div>
          <div className="absolute inset-0 rounded-3xl border border-accent-cyan/15 animate-ping-slow" />
        </div>

        <h1 className="text-6xl font-light tracking-tight text-white mb-4 leading-tight">
          Welcome to{' '}
          <span className="text-accent-cyan text-glow-cyan font-medium">ClinicAI</span>
        </h1>
        <p className="text-white/40 text-xl font-light max-w-lg mx-auto leading-relaxed">
          Contactless pre-triage powered by AI.
          <br />
          No touching. No waiting. Just you and the camera.
        </p>
      </div>

      {/* Language picker */}
      <div className="relative z-10 flex flex-col items-center gap-3">
        <div className="flex items-center gap-2 text-white/25 text-xs uppercase tracking-widest">
          <span>👊 prev</span>
          <span className="text-white/10">·</span>
          <span>Select your language</span>
          <span className="text-white/10">·</span>
          <span>next 👍</span>
        </div>
        <div className="flex gap-3">
          {LANGUAGES.map((l, i) => (
            <button
              key={l.code}
              onClick={() => setLangIndex(i)}
              className={`px-5 py-3 rounded-xl border text-sm transition-all duration-200 ${
                i === langIndex
                  ? 'border-accent-cyan bg-accent-cyan/10 text-accent-cyan glow-cyan scale-105'
                  : 'border-white/10 bg-white/3 text-white/40 hover:border-white/25 hover:text-white/60'
              }`}
            >
              <span className="block font-medium">{l.native}</span>
              <span className="block text-xs opacity-60 mt-0.5">{l.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Palm CTA */}
      <div className="relative z-10 flex flex-col items-center gap-5">
        <div className="flex items-center gap-4">
          <div className="h-px w-24 bg-gradient-to-r from-transparent to-accent-cyan/30" />
          <p className="text-white/50 text-sm uppercase tracking-[0.2em]">Show open palm to begin</p>
          <div className="h-px w-24 bg-gradient-to-l from-transparent to-accent-cyan/30" />
        </div>

        <div className="relative w-24 h-24 flex items-center justify-center">
          <div className={`w-20 h-20 rounded-full border-2 flex items-center justify-center transition-all duration-300 ${
            currentGesture === 'Open_Palm'
              ? 'border-accent-cyan bg-accent-cyan/10 glow-cyan scale-110'
              : 'border-white/15'
          }`}>
            <Hand strokeWidth={1.2} className={`w-10 h-10 transition-colors duration-300 ${
              currentGesture === 'Open_Palm' ? 'text-accent-cyan' : 'text-white/30'
            }`} />
          </div>
          {currentGesture !== 'Open_Palm' && (
            <div className="absolute inset-0 rounded-full border border-white/10 animate-ping-slow" />
          )}
        </div>

        {currentGesture === 'Open_Palm' && gestureReady && (
          <p className="text-accent-cyan text-sm animate-fade-in">Palm detected — starting…</p>
        )}
      </div>

      <div className="absolute bottom-8 z-10">
        <GestureIndicator current={currentGesture} />
      </div>

      <div className="absolute top-6 left-6 w-8 h-8 border-l-2 border-t-2 border-white/8 rounded-tl-lg pointer-events-none" />
      <div className="absolute top-6 right-6 w-8 h-8 border-r-2 border-t-2 border-white/8 rounded-tr-lg pointer-events-none" />
      <div className="absolute bottom-6 left-6 w-8 h-8 border-l-2 border-b-2 border-white/8 rounded-bl-lg pointer-events-none" />
      <div className="absolute bottom-6 right-6 w-8 h-8 border-r-2 border-b-2 border-white/8 rounded-br-lg pointer-events-none" />
    </div>
  )
}
