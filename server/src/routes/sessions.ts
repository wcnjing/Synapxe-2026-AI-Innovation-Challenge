import { Router } from 'express'
import { getRecentSessions, getSession, getSessionVitals, db } from '../db/index.js'

const router = Router()

router.get('/', (_req, res) => {
  res.json(getRecentSessions())
})

router.get('/:id/queue', (req, res) => {
  const session = getSession(req.params.id)
  if (!session) return res.status(404).json({ error: 'Not found' })

  // Count sessions that started before this one and haven't ended yet (waiting ahead)
  const ahead = db.data.sessions.filter(
    (s) => !s.endedAt && s.startedAt < session.startedAt && s.id !== session.id
  ).length

  res.json({
    queueNumber: session.queueNumber ?? null,
    ahead,
  })
})

router.get('/:id', (req, res) => {
  const session = getSession(req.params.id)
  if (!session) return res.status(404).json({ error: 'Not found' })
  const vitals = getSessionVitals(req.params.id)
  res.json({ session, vitals })
})

export default router
