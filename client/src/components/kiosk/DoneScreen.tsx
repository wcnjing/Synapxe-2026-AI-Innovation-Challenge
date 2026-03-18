import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { speak } from '../../lib/speech'

const RESET_SECONDS = 45

interface Props {
  onRestart: () => void
  sessionId: string | null
}

interface SessionData {
  session: {
    id: string
    startedAt: string
    urgency: string
    intakeStatus?: string
    patientSummary?: string
    queueNumber?: number
  }
}

interface QueueData {
  queueNumber: number | null
  ahead: number
}

export default function DoneScreen({ onRestart, sessionId }: Props) {
  const [countdown, setCountdown] = useState(RESET_SECONDS)
  const [sessionData, setSessionData] = useState<SessionData | null>(null)
  const [queueData, setQueueData] = useState<QueueData | null>(null)
  const [summaryReady, setSummaryReady] = useState(false)

  useEffect(() => {
    speak('All done! The nurse has been notified and will be with you shortly. Your summary is being prepared. Thank you for using ClinicAI.')

    const interval = setInterval(() => {
      setCountdown((n) => {
        if (n <= 1) { clearInterval(interval); onRestart(); return 0 }
        return n - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [])

  // Fetch session data (poll until patientSummary is ready)
  useEffect(() => {
    if (!sessionId) return

    let attempts = 0
    const poll = async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}`)
        if (!res.ok) throw new Error()
        const data: SessionData = await res.json()
        setSessionData(data)
        if (data.session.patientSummary || attempts >= 8) {
          setSummaryReady(true)
        } else {
          attempts++
          setTimeout(poll, 2000)
        }
      } catch {
        attempts++
        if (attempts < 8) setTimeout(poll, 2000)
        else setSummaryReady(true)
      }
    }
    setTimeout(poll, 3000)
  }, [sessionId])

  // Fetch queue position
  useEffect(() => {
    if (!sessionId) return
    const fetchQueue = async () => {
      try {
        const res = await fetch(`/api/sessions/${sessionId}/queue`)
        if (!res.ok) return
        const data: QueueData = await res.json()
        setQueueData(data)
      } catch { /* silent */ }
    }
    fetchQueue()
    // Re-poll queue position every 10s (patients ahead may change)
    const t = setInterval(fetchQueue, 10000)
    return () => clearInterval(t)
  }, [sessionId])

  const pct = ((RESET_SECONDS - countdown) / RESET_SECONDS) * 100
  const urgency = sessionData?.session.urgency ?? 'low'
  const urgencyColor =
    urgency === 'high' ? 'text-accent-red border-accent-red/30 bg-accent-red/8' :
    urgency === 'moderate' ? 'text-accent-amber border-accent-amber/30 bg-accent-amber/8' :
    'text-accent-green border-accent-green/30 bg-accent-green/8'

  const patientUrl = sessionId
    ? `${window.location.origin}/summary/${sessionId}`
    : window.location.origin

  return (
    <div className="relative flex flex-col items-center justify-center h-full gap-6 animate-slide-up px-8 overflow-hidden">
      {/* Background glows */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full bg-accent-green/4 blur-3xl pointer-events-none" />
      <div className="absolute inset-0 bg-grid opacity-40 pointer-events-none" />

      <div className="flex items-start gap-12 z-10 w-full max-w-3xl">

        {/* Left — success + queue */}
        <div className="flex flex-col items-center gap-5 flex-shrink-0">
          {/* Countdown ring */}
          <div className="relative">
            <svg className="absolute inset-0 w-28 h-28 -rotate-90" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(0,229,160,0.1)" strokeWidth="4" />
              <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(0,229,160,0.5)"
                strokeWidth="4" strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 44}`}
                strokeDashoffset={`${2 * Math.PI * 44 * (1 - pct / 100)}`}
                style={{ transition: 'stroke-dashoffset 0.9s linear' }}
              />
            </svg>
            <div className="w-28 h-28 rounded-full bg-accent-green/8 border border-accent-green/20 flex items-center justify-center glow-green">
              <svg className="w-12 h-12 text-accent-green" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
          </div>

          <div className="text-center">
            <h2 className="text-3xl font-light text-white mb-1 text-glow-green">All done</h2>
            <p className="text-white/35 text-sm max-w-[180px] leading-relaxed mx-auto">
              The nurse has been notified.
            </p>
          </div>

          {/* Queue number card */}
          {queueData && queueData.queueNumber !== null && (
            <div className="w-full rounded-xl border border-white/8 bg-surface-1 px-5 py-4 text-center space-y-1">
              <p className="text-white/25 text-[10px] uppercase tracking-widest">Queue number</p>
              <p className="text-4xl font-light text-white">{queueData.queueNumber}</p>
              <p className="text-white/30 text-xs">
                {queueData.ahead === 0
                  ? 'You are next'
                  : queueData.ahead === 1
                  ? '1 patient ahead of you'
                  : `${queueData.ahead} patients ahead of you`}
              </p>
            </div>
          )}

          {/* Urgency badge */}
          {sessionData && (
            <span className={`text-xs px-3 py-1.5 rounded-full border uppercase tracking-wider font-medium ${urgencyColor}`}>
              {urgency} priority
            </span>
          )}

          <div className="flex items-center gap-2 text-white/15 text-xs uppercase tracking-widest">
            <div className="w-px h-4 bg-white/10" />
            <span>Resetting in {countdown}s</span>
            <div className="w-px h-4 bg-white/10" />
          </div>
        </div>

        {/* Divider */}
        <div className="w-px self-stretch bg-white/8" />

        {/* Right — summary + QR */}
        <div className="flex-1 flex flex-col gap-5">
          {/* Patient summary */}
          <div className="rounded-xl border border-white/8 bg-surface-1 p-5 space-y-2">
            <p className="text-white/25 text-[10px] uppercase tracking-widest">Your summary</p>
            {summaryReady && sessionData?.session.patientSummary ? (
              <p className="text-white/70 text-sm leading-relaxed">
                {sessionData.session.patientSummary}
              </p>
            ) : (
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-white/20 animate-pulse" />
                <p className="text-white/25 text-sm">Generating your summary…</p>
              </div>
            )}
          </div>

          {/* QR code */}
          <div className="rounded-xl border border-white/8 bg-surface-1 p-5 flex flex-col items-center gap-3">
            <p className="text-white/25 text-[10px] uppercase tracking-widest self-start">Show to your nurse</p>
            <div className="rounded-xl bg-white p-3">
              <QRCodeSVG
                value={patientUrl}
                size={140}
                bgColor="#ffffff"
                fgColor="#0d0f14"
                level="M"
              />
            </div>
            <p className="text-white/25 text-xs text-center max-w-[200px] leading-relaxed">
              Scan with your phone to track your queue position
            </p>
          </div>
        </div>
      </div>

      {/* Corner accents */}
      <div className="absolute top-6 left-6 w-8 h-8 border-l-2 border-t-2 border-white/8 rounded-tl-lg pointer-events-none" />
      <div className="absolute top-6 right-6 w-8 h-8 border-r-2 border-t-2 border-white/8 rounded-tr-lg pointer-events-none" />
      <div className="absolute bottom-6 left-6 w-8 h-8 border-l-2 border-b-2 border-white/8 rounded-bl-lg pointer-events-none" />
      <div className="absolute bottom-6 right-6 w-8 h-8 border-r-2 border-b-2 border-white/8 rounded-br-lg pointer-events-none" />
    </div>
  )
}
