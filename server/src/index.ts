import 'dotenv/config'
import express from 'express'
import { createServer } from 'http'
import { Server } from 'socket.io'
import cors from 'cors'
import { v4 as uuidv4 } from 'uuid'
import { initDb, upsertSession, addVital, getLastVital } from './db/index.js'
import sessionsRouter from './routes/sessions.js'
import { chatWithPatient, generateTriageSummary, generatePatientSummary, transcribeAudio, type IntakeMessage, type Language } from './services/qwen.js'

const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, { cors: { origin: '*' } })

app.use(cors())
app.use(express.json({ limit: '20mb' }))
app.use('/api/sessions', sessionsRouter)

app.post('/api/transcribe', async (req, res) => {
  const { audio, language = 'en' } = req.body
  if (!audio) return res.status(400).json({ error: 'No audio', text: '' })
  try {
    const buffer = Buffer.from(audio, 'base64')
    const text = await transcribeAudio(buffer, language as Language)
    console.log(`[Whisper] lang=${language} → "${text}"`)
    res.json({ text })
  } catch (err: any) {
    console.error('[Whisper] Error:', err?.message ?? err)
    res.status(500).json({ error: 'Transcription failed', text: '' })
  }
})

const MIN_PATIENT_MESSAGES = 6

const activeSessions = new Map<string, { id: string; intakeMessages: IntakeMessage[]; queueNumber: number; language: Language }>()
let queueCounter = 0

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id)

  socket.on('kiosk:start_session', ({ language = 'en' }: { language?: Language } = {}) => {
    const sessionId = uuidv4()
    queueCounter += 1
    const queueNumber = queueCounter
    upsertSession({ id: sessionId, startedAt: new Date().toISOString(), urgency: 'low', queueNumber, language })
    activeSessions.set(socket.id, { id: sessionId, intakeMessages: [], queueNumber, language })
    console.log(`Session started: ${sessionId} [lang=${language}]`)
    socket.join('kiosk')
    socket.emit('kiosk:session_created', { sessionId })
    io.to('nurse').emit('nurse:new_session', { sessionId })
  })

  socket.on('kiosk:intake_message', async ({ text }: { text: string }) => {
    const session = activeSessions.get(socket.id)
    if (!session) return

    session.intakeMessages.push({ role: 'user', content: text })

    const patientMessageCount = session.intakeMessages.filter(m => m.role === 'user').length
    console.log(`[Intake] Patient message #${patientMessageCount}: "${text}"`)

    let reply = ''
    try {
      reply = await chatWithPatient(session.intakeMessages, session.language)
      console.log(`[Intake] Qwen reply: "${reply}"`)
    } catch (err: any) {
      const status = err?.status ?? err?.response?.status ?? '?'
      const msg = err?.message ?? String(err)
      console.error(`[Intake] Qwen API error (HTTP ${status}): ${msg}`)
      console.error(`[Intake] Key in use: ${process.env.GROQ_API_KEY?.slice(0, 12)}…`)

      // Retry once after a short delay
      await new Promise(r => setTimeout(r, 1000))
      try {
        reply = await chatWithPatient(session.intakeMessages, session.language)
        console.log(`[Intake] Qwen retry succeeded: "${reply}"`)
      } catch (err2: any) {
        const status2 = err2?.status ?? err2?.response?.status ?? '?'
        console.error(`[Intake] Qwen retry failed (HTTP ${status2}): ${err2?.message ?? err2}`)
        session.intakeMessages.pop()
        socket.emit('kiosk:intake_reply', {
          text: "I'm sorry, I didn't hear you clearly. Could you repeat that?"
        })
        return
      }
    }

    if (!reply || reply.trim() === '') {
      console.warn('[Intake] Empty reply from Qwen')
      session.intakeMessages.pop()
      socket.emit('kiosk:intake_reply', {
        text: "Could you say that again? I want to make sure I have it right."
      })
      return
    }

    session.intakeMessages.push({ role: 'assistant', content: reply })

    const cleanReply = reply.replace('[INTAKE_DONE]', '').trim()
    socket.emit('kiosk:intake_reply', { text: cleanReply })

    const intakeDone = reply.includes('[INTAKE_DONE]') && patientMessageCount >= MIN_PATIENT_MESSAGES
    if (intakeDone) {
      console.log('[Intake] Ready after', patientMessageCount, 'patient messages')
      socket.emit('kiosk:intake_ready') // signals client to show "proceed" prompt, does NOT auto-advance
    }
  })

  socket.on('kiosk:vitals', (data: { heartRate: number; spo2: number; painScore: number }) => {
    const session = activeSessions.get(socket.id)
    if (!session) return

    addVital({
      id: uuidv4(),
      sessionId: session.id,
      timestamp: new Date().toISOString(),
      heartRate: data.heartRate,
      spo2: data.spo2,
      painScore: data.painScore,
    })

    io.to('nurse').emit('nurse:vitals_update', { sessionId: session.id, ...data })
  })

  socket.on('kiosk:end_session', async (data: { frameBase64?: string }) => {
    const session = activeSessions.get(socket.id)
    if (!session) return

    const patientMsgCount = session.intakeMessages.filter(m => m.role === 'user').length
    const intakeStatus =
      patientMsgCount >= 6 ? 'complete' :
      patientMsgCount >= 3 ? 'partial'  : 'incomplete'
    console.log(`[Session] Ending with intakeStatus=${intakeStatus} (${patientMsgCount} patient messages)`)

    const lastVital = getLastVital(session.id)

    const transcript = session.intakeMessages
      .filter((m) => m.role !== 'system')
      .map((m) => `${m.role === 'user' ? 'Patient' : 'Assistant'}: ${m.content}`)
      .join('\n')

    let triage: { summary: string; urgency: 'low' | 'moderate' | 'high' } = { summary: 'Vitals captured.', urgency: 'low' }

    if (lastVital) {
      try {
        triage = await generateTriageSummary(
          transcript,
          { heartRate: lastVital.heartRate, spo2: lastVital.spo2, painScore: lastVital.painScore },
          data.frameBase64
        )
      } catch (err) {
        console.error('[Triage] Error:', err)
      }
    }

    // Generate patient-facing summary in parallel
    let patientSummary = 'Your intake has been recorded. The nurse will be with you shortly.'
    if (lastVital) {
      try {
        patientSummary = await generatePatientSummary(
          transcript,
          { heartRate: lastVital.heartRate, spo2: lastVital.spo2 },
          triage.urgency
        )
      } catch (err) {
        console.error('[PatientSummary] Error:', err)
      }
    }

    upsertSession({
      id: session.id,
      endedAt: new Date().toISOString(),
      intakeSummary: transcript,
      qwenTriage: triage.summary,
      patientSummary,
      urgency: triage.urgency,
      intakeStatus,
    })

    socket.emit('kiosk:session_ended')
    io.to('nurse').emit('nurse:session_complete', {
      sessionId: session.id,
      triage: triage.summary,
      urgency: triage.urgency,
    })

    activeSessions.delete(socket.id)
  })

  socket.on('nurse:join', () => {
    socket.join('nurse')
    console.log('Nurse joined dashboard')
  })

  socket.on('disconnect', () => {
    activeSessions.delete(socket.id)
    console.log('Client disconnected:', socket.id)
  })
})

const PORT = process.env.PORT ?? 3001

async function main() {
  const key = process.env.GROQ_API_KEY
  const base = process.env.GROQ_BASE_URL
  if (!key) {
    console.error('ERROR: GROQ_API_KEY is not set. Check your .env file.')
    process.exit(1)
  }
  console.log(`[Config] Groq key: ${key.slice(0, 12)}… | base: ${base}`)

  await initDb()
  httpServer.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`)
  })
}

main()
