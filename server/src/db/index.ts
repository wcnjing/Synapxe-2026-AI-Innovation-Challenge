import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'
import { join } from 'path'

export interface VitalRecord {
  id: string
  sessionId: string
  timestamp: string
  heartRate: number
  spo2: number
  painScore: number
}

export interface SessionRecord {
  id: string
  patientName?: string
  startedAt: string
  endedAt?: string
  intakeSummary?: string
  qwenTriage?: string
  patientSummary?: string
  urgency: 'low' | 'moderate' | 'high'
  intakeStatus?: 'incomplete' | 'partial' | 'complete'
  queueNumber?: number
  language?: 'en' | 'zh' | 'ms' | 'ta'
}

interface DbData {
  sessions: SessionRecord[]
  vitals: VitalRecord[]
}

const defaultData: DbData = { sessions: [], vitals: [] }
const adapter = new JSONFile<DbData>(join(process.cwd(), 'clinic.json'))
export const db = new Low<DbData>(adapter, defaultData)

export async function initDb() {
  await db.read()
  db.data ??= defaultData
}

export function getSession(id: string): SessionRecord | undefined {
  return db.data.sessions.find((s) => s.id === id)
}

export function upsertSession(session: Partial<SessionRecord> & { id: string }) {
  const idx = db.data.sessions.findIndex((s) => s.id === session.id)
  if (idx === -1) {
    db.data.sessions.unshift({ urgency: 'low', startedAt: new Date().toISOString(), ...session } as SessionRecord)
  } else {
    db.data.sessions[idx] = { ...db.data.sessions[idx], ...session }
  }
  db.write()
}

export function addVital(vital: VitalRecord) {
  db.data.vitals.push(vital)
  db.write()
}

export function getSessionVitals(sessionId: string): VitalRecord[] {
  return db.data.vitals.filter((v) => v.sessionId === sessionId)
}

export function getLastVital(sessionId: string): VitalRecord | undefined {
  const vitals = getSessionVitals(sessionId)
  return vitals[vitals.length - 1]
}

export function getRecentSessions(limit = 50): (SessionRecord & { lastHr?: number; lastSpo2?: number; lastPain?: number })[] {
  return db.data.sessions.slice(0, limit).map((s) => {
    const last = getLastVital(s.id)
    return {
      ...s,
      lastHr: last?.heartRate,
      lastSpo2: last?.spo2,
      lastPain: last?.painScore,
    }
  })
}
