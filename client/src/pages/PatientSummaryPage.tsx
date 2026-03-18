import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'

interface SessionData {
  session: {
    id: string
    startedAt: string
    urgency: 'low' | 'moderate' | 'high'
    patientSummary?: string
    queueNumber?: number
    intakeStatus?: string
    endedAt?: string
  }
  vitals: { heartRate: number; spo2: number; timestamp: string }[]
}

interface QueueData {
  queueNumber: number | null
  ahead: number
}

export default function PatientSummaryPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const [data, setData] = useState<SessionData | null>(null)
  const [queue, setQueue] = useState<QueueData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!sessionId) return

    const fetchAll = async () => {
      try {
        const [sessionRes, queueRes] = await Promise.all([
          fetch(`/api/sessions/${sessionId}`),
          fetch(`/api/sessions/${sessionId}/queue`),
        ])
        if (sessionRes.ok) setData(await sessionRes.json())
        if (queueRes.ok) setQueue(await queueRes.json())
      } finally {
        setLoading(false)
      }
    }

    fetchAll()
    // Re-poll every 10s — queue position changes as patients are seen
    const t = setInterval(fetchAll, 10000)
    return () => clearInterval(t)
  }, [sessionId])

  const urgency = data?.session.urgency ?? 'low'
  const lastVital = data?.vitals[data.vitals.length - 1]

  const urgencyConfig = {
    high:     { label: 'High Priority',     bg: 'bg-red-500/15',    border: 'border-red-500/30',    text: 'text-red-400',    dot: 'bg-red-400' },
    moderate: { label: 'Moderate Priority', bg: 'bg-amber-500/15',  border: 'border-amber-500/30',  text: 'text-amber-400',  dot: 'bg-amber-400' },
    low:      { label: 'Standard Priority', bg: 'bg-emerald-500/15',border: 'border-emerald-500/30',text: 'text-emerald-400',dot: 'bg-emerald-400' },
  }[urgency]

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0d0f14] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 rounded-full border-2 border-cyan-400/40 border-t-cyan-400 animate-spin" />
          <p className="text-white/30 text-sm">Loading your summary…</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#0d0f14] flex items-center justify-center px-6">
        <p className="text-white/40 text-sm text-center">Session not found. Please ask a nurse for assistance.</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0d0f14] text-white px-5 py-10 max-w-sm mx-auto space-y-5">

      {/* Header */}
      <div className="text-center space-y-1 pb-2">
        <div className="inline-flex items-center gap-2 mb-3">
          <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
          <span className="text-cyan-400 text-xs uppercase tracking-widest font-medium">ClinicAI</span>
        </div>
        <h1 className="text-2xl font-light">Your Visit Summary</h1>
        <p className="text-white/30 text-sm">Keep this page open while you wait</p>
      </div>

      {/* Queue card */}
      {queue?.queueNumber != null && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-center space-y-2">
          <p className="text-white/30 text-xs uppercase tracking-widest">Your queue number</p>
          <p className="text-6xl font-light text-white">{queue.queueNumber}</p>
          <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs border mt-1 ${urgencyConfig.bg} ${urgencyConfig.border} ${urgencyConfig.text}`}>
            <div className={`w-1.5 h-1.5 rounded-full ${urgencyConfig.dot}`} />
            {urgencyConfig.label}
          </div>
          <p className="text-white/35 text-sm pt-1">
            {queue.ahead === 0
              ? 'You are next — please make your way to the desk.'
              : queue.ahead === 1
              ? '1 patient is ahead of you.'
              : `${queue.ahead} patients are ahead of you.`}
          </p>
        </div>
      )}

      {/* Patient summary */}
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-2">
        <p className="text-white/30 text-xs uppercase tracking-widest">Summary</p>
        {data.session.patientSummary ? (
          <p className="text-white/80 text-sm leading-relaxed">{data.session.patientSummary}</p>
        ) : (
          <div className="flex items-center gap-2 py-2">
            <div className="w-1.5 h-1.5 rounded-full bg-white/20 animate-pulse" />
            <p className="text-white/30 text-sm">Your summary is being prepared…</p>
          </div>
        )}
      </div>

      {/* Vitals */}
      {lastVital && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3">
          <p className="text-white/30 text-xs uppercase tracking-widest">Recorded vitals</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-cyan-500/8 border border-cyan-500/15 p-3 text-center">
              <p className="text-cyan-400 text-2xl font-light">{lastVital.heartRate}</p>
              <p className="text-white/30 text-xs mt-0.5">BPM</p>
            </div>
            <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/15 p-3 text-center">
              <p className="text-emerald-400 text-2xl font-light">{lastVital.spo2.toFixed(1)}</p>
              <p className="text-white/30 text-xs mt-0.5">SpO₂ %</p>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <p className="text-center text-white/15 text-xs pt-2">
        If you feel your condition is worsening, please let a member of staff know immediately.
      </p>
    </div>
  )
}
