import { useEffect, useState, useRef } from 'react'
import { getSocket } from '../hooks/useSocket'
import VitalCard from '../components/shared/VitalCard'

interface Session {
  id: string
  startedAt: string
  endedAt?: string
  intakeSummary?: string
  qwenTriage?: string
  urgency: 'low' | 'moderate' | 'high'
  intakeStatus?: 'incomplete' | 'partial' | 'complete'
  lastHr?: number
  lastSpo2?: number
  lastPain?: number
}

const intakeStatusStyle = {
  complete:   'text-accent-green border-accent-green/20 bg-accent-green/5',
  partial:    'text-accent-amber border-accent-amber/20 bg-accent-amber/5',
  incomplete: 'text-accent-red   border-accent-red/20   bg-accent-red/5',
}

interface LiveVitals {
  heartRate: number
  spo2: number
  painScore: number
}

const urgencyStyle = {
  low:      { dot: 'bg-accent-green',              badge: 'text-accent-green  border-accent-green/20  bg-accent-green/5',  bar: 'bg-accent-green' },
  moderate: { dot: 'bg-accent-amber animate-pulse', badge: 'text-accent-amber  border-accent-amber/20  bg-accent-amber/5',  bar: 'bg-accent-amber' },
  high:     { dot: 'bg-accent-red   animate-pulse', badge: 'text-accent-red    border-accent-red/20    bg-accent-red/5',    bar: 'bg-accent-red' },
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  return `${Math.floor(m / 60)}h ${m % 60}m ago`
}

export default function NursePage() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [liveVitals, setLiveVitals] = useState<Record<string, LiveVitals>>({})
  const [selectedId, setSelectedId] = useState<string | null>(
    new URLSearchParams(window.location.search).get('session')
  )
  const [activeSessions, setActiveSessions] = useState<Set<string>>(new Set())
  const socket = getSocket()

  useEffect(() => {
    fetch('/api/sessions')
      .then((r) => r.json())
      .then(setSessions)
      .catch(console.error)

    socket.emit('nurse:join')

    socket.on('nurse:new_session', ({ sessionId }: { sessionId: string }) => {
      setActiveSessions((prev) => new Set([...prev, sessionId]))
      setSessions((prev) => [
        { id: sessionId, startedAt: new Date().toISOString(), urgency: 'low' },
        ...prev,
      ])
    })

    socket.on('nurse:vitals_update', ({ sessionId, heartRate, spo2, painScore }: { sessionId: string } & LiveVitals) => {
      setLiveVitals((prev) => ({ ...prev, [sessionId]: { heartRate, spo2, painScore } }))
    })

    socket.on('nurse:session_complete', ({
      sessionId, triage, urgency,
    }: { sessionId: string; triage: string; urgency: 'low' | 'moderate' | 'high' }) => {
      setActiveSessions((prev) => {
        const next = new Set(prev)
        next.delete(sessionId)
        return next
      })
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? { ...s, endedAt: new Date().toISOString(), qwenTriage: triage, urgency }
            : s
        )
      )
    })

    return () => {
      socket.off('nurse:new_session')
      socket.off('nurse:vitals_update')
      socket.off('nurse:session_complete')
    }
  }, [])

  const urgencyRank = { high: 0, moderate: 1, low: 2 }

  const sortedSessions = [...sessions].sort((a, b) => {
    const aActive = activeSessions.has(a.id) ? 0 : 1
    const bActive = activeSessions.has(b.id) ? 0 : 1
    if (aActive !== bActive) return aActive - bActive
    return urgencyRank[a.urgency] - urgencyRank[b.urgency]
  })

  const selected = sessions.find((s) => s.id === selectedId)
  const live = selectedId ? liveVitals[selectedId] : undefined
  const isActive = selectedId ? activeSessions.has(selectedId) : false

  return (
    <div className="h-screen w-screen bg-surface flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-8 py-4 border-b border-white/5 bg-surface-1/50 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-accent-cyan/10 border border-accent-cyan/20 flex items-center justify-center">
            <div className="w-2 h-2 rounded-full bg-accent-cyan" />
          </div>
          <span className="text-white font-medium text-sm tracking-tight">ClinicAI</span>
          <span className="text-white/20 text-sm">/</span>
          <span className="text-white/40 text-sm">Nurse Dashboard</span>
        </div>

        <div className="flex items-center gap-6">
          {/* Stats */}
          <div className="flex items-center gap-4 text-xs text-white/30">
            <span>{activeSessions.size} active</span>
            <span className="w-px h-3 bg-white/10" />
            <span>{sessions.length} total</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-accent-green animate-pulse" />
            <span className="text-white/30 text-xs">Live</span>
          </div>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Session list */}
        <div className="w-80 border-r border-white/5 flex flex-col overflow-hidden bg-surface/50">
          <div className="px-5 py-3 border-b border-white/5">
            <p className="text-white/30 text-xs uppercase tracking-widest">Patients</p>
          </div>
          <div className="flex-1 overflow-y-auto">
            {sessions.length === 0 && (
              <div className="px-5 py-10 text-center">
                <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-3">
                  <div className="w-3 h-3 rounded-full bg-white/15" />
                </div>
                <p className="text-white/20 text-sm">Waiting for patients…</p>
              </div>
            )}
            {sortedSessions.map((s) => {
              const lv = liveVitals[s.id]
              const active = activeSessions.has(s.id)
              const u = urgencyStyle[s.urgency]
              const isSelected = selectedId === s.id
              return (
                <button
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={`relative w-full text-left px-5 py-4 border-b border-white/5 hover:bg-surface-1 transition-all ${
                    isSelected ? 'bg-surface-2' : ''
                  }`}
                >
                  {/* Left urgency bar */}
                  <div className={`absolute left-0 top-0 bottom-0 w-0.5 ${u.bar} opacity-60`} />

                  <div className="flex items-start justify-between mb-1.5 pl-1">
                    <span className="text-white text-sm font-mono">
                      {s.id.slice(0, 8)}
                    </span>
                    <div className="flex items-center gap-2">
                      {active && (
                        <span className="text-[10px] text-accent-red uppercase tracking-wider font-medium">● Live</span>
                      )}
                      <div className={`w-2 h-2 rounded-full ${u.dot}`} />
                    </div>
                  </div>

                  <div className="pl-1 space-y-1">
                    <p className="text-white/30 text-xs">{timeAgo(s.startedAt)}</p>
                    {active && lv && (
                      <p className="text-accent-cyan text-xs font-mono">
                        {lv.heartRate} BPM · {lv.spo2.toFixed(1)}% SpO₂
                      </p>
                    )}
                    {!active && s.urgency !== 'low' && (
                      <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full border ${u.badge} uppercase tracking-wider`}>
                        {s.urgency}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Detail panel */}
        <div className="flex-1 overflow-y-auto p-8">
          {!selected ? (
            <div className="h-full flex flex-col items-center justify-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white/3 border border-white/5 flex items-center justify-center">
                <svg className="w-8 h-8 text-white/15" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                    d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                </svg>
              </div>
              <p className="text-white/20 text-sm">Select a patient to view details</p>
            </div>
          ) : (
            <div className="max-w-2xl space-y-6 animate-fade-in">
              {/* Session header */}
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {isActive && <div className="w-1.5 h-1.5 rounded-full bg-accent-red animate-pulse" />}
                    <p className="text-white/25 text-xs font-mono">{selected.id}</p>
                  </div>
                  <p className="text-white text-lg font-light">
                    {new Date(selected.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                  {selected.endedAt && (
                    <p className="text-white/30 text-sm mt-0.5">
                      Ended {new Date(selected.endedAt).toLocaleTimeString([], { timeStyle: 'short' })}
                      {' · '}
                      {Math.round((new Date(selected.endedAt).getTime() - new Date(selected.startedAt).getTime()) / 60000)}m session
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {selected.intakeStatus && (
                    <span className={`text-xs px-3 py-1.5 rounded-full border uppercase tracking-wider ${intakeStatusStyle[selected.intakeStatus]}`}>
                      Intake {selected.intakeStatus}
                    </span>
                  )}
                  <span className={`text-xs px-3 py-1.5 rounded-full border ${urgencyStyle[selected.urgency].badge} uppercase tracking-wider font-medium`}>
                    {selected.urgency}
                  </span>
                </div>
              </div>

              {/* Vitals */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-accent-cyan animate-pulse' : 'bg-white/20'}`} />
                  <p className="text-white/30 text-xs uppercase tracking-widest">
                    {isActive ? 'Live Vitals' : 'Final Vitals'}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <VitalCard
                    label="Heart Rate"
                    value={live?.heartRate ?? selected.lastHr ?? null}
                    unit="BPM"
                    color="cyan"
                    size="sm"
                    status={(live?.heartRate ?? selected.lastHr ?? 0) > 100 ? 'warning' : 'normal'}
                  />
                  <VitalCard
                    label="SpO₂"
                    decimals={1}
                    value={live?.spo2 ?? selected.lastSpo2 ?? null}
                    unit="%"
                    color="green"
                    size="sm"
                    status={(live?.spo2 ?? selected.lastSpo2 ?? 100) < 94 ? 'critical' : 'normal'}
                  />
                  <VitalCard
                    label="Pain Score"
                    value={live?.painScore ?? selected.lastPain ?? null}
                    unit="/ 10"
                    color="amber"
                    size="sm"
                    status={(live?.painScore ?? selected.lastPain ?? 0) >= 7 ? 'critical' : (live?.painScore ?? selected.lastPain ?? 0) >= 4 ? 'warning' : 'normal'}
                  />
                </div>
              </div>

              {/* Intake transcript */}
              {selected.intakeSummary && (
                <div className="bg-surface-1 border border-white/5 rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-white/5">
                    <p className="text-white/30 text-xs uppercase tracking-widest">Intake Transcript</p>
                  </div>
                  <div className="p-5 space-y-3 max-h-64 overflow-y-auto">
                    {selected.intakeSummary.split('\n').map((line, i) => (
                      <p key={i} className={`text-sm leading-relaxed ${
                        line.startsWith('Patient:') ? 'text-white/70' : 'text-white/35'
                      }`}>
                        {line}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* AI triage note */}
              {selected.qwenTriage ? (
                <div className="bg-surface-2 border border-accent-cyan/12 rounded-xl overflow-hidden">
                  <div className="flex items-center gap-2 px-5 py-3 border-b border-accent-cyan/8">
                    <div className="w-1.5 h-1.5 rounded-full bg-accent-cyan" />
                    <p className="text-accent-cyan text-xs uppercase tracking-widest">AI Triage Note</p>
                  </div>
                  <p className="text-white/70 text-sm leading-relaxed p-5">{selected.qwenTriage}</p>
                </div>
              ) : isActive ? (
                <div className="bg-surface-1 border border-white/5 rounded-xl p-5">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 rounded-full bg-white/15 animate-pulse" />
                    <p className="text-white/25 text-sm">AI triage note will appear when scan completes…</p>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
