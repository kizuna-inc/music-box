import { Hono } from 'hono'
import { getTransaction } from '../db'
import { startTrackPlayback } from './spotify/play'

const requestSong = new Hono()

// In-memory song request queue (use SQLite in production)
const songRequests: Array<{
  id: string
  track_id: string
  track_name: string
  track_artist: string
  track_album: string
  requester_name: string
  requester_message: string
  payment_id: string
  status: 'pending' | 'queued' | 'playing' | 'completed' | 'failed'
  created_at: number
}> = []

// POST /api/request-song - Queue a song request after payment
requestSong.post('/', async (c) => {
  const body = await c.req.json()
  const { track_id, track_name, track_artist, track_album, requester_name, requester_message, payment_id } = body

  if (!track_id || !track_name || !requester_name || !payment_id) {
    return c.json({ error: 'Missing required fields' }, 400)
  }

  // Verify payment exists in SQLite and is confirmed (not pending or held)
  const tx = getTransaction(payment_id)
  if (!tx) {
    return c.json({ error: 'Payment transaction not found' }, 404)
  }
  if (tx.status === 'held') {
    return c.json({ error: 'Transaction is currently on hold' }, 409)
  }
  if (tx.status !== 'paid' && tx.status !== 'completed') {
    return c.json({ error: 'Payment has not been confirmed' }, 400)
  }

  const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`

  const request = {
    id: requestId,
    track_id,
    track_name,
    track_artist,
    track_album: track_album || '',
    requester_name,
    requester_message: requester_message || '',
    payment_id,
    status: 'queued' as const,
    created_at: Date.now()
  }

  songRequests.push(request)

  // In production, here you would:
  // 1. Add to playback queue
  // 2. Trigger Spotify playback via /spotify/play/:trackId
  // 3. Update status as it progresses

  return c.json({
    ...request,
    message: 'Song request queued successfully'
  })
})

// GET /api/request-song/queue - Get current queue
requestSong.get('/queue', (c) => {
  return c.json({
    queue: songRequests.filter(r => r.status !== 'completed' && r.status !== 'failed')
      .sort((a, b) => a.created_at - b.created_at)
  })
})

// GET /api/request-song/history - Get request history
requestSong.get('/history', (c) => {
  return c.json({
    history: songRequests
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, 100)
  })
})

// GET /api/request-song/:id - Get specific request
requestSong.get('/:id', (c) => {
  const id = c.req.param('id')
  const request = songRequests.find(r => r.id === id)

  if (!request) {
    return c.json({ error: 'Request not found' }, 404)
  }

  return c.json(request)
})

// POST /api/request-song/:id/play - Manually trigger playback (admin)
requestSong.post('/:id/play', async (c) => {
  const id = c.req.param('id')
  const request = songRequests.find(r => r.id === id)

  if (!request) {
    return c.json({ error: 'Request not found' }, 404)
  }

  if (request.status === 'playing' || request.status === 'completed') {
    return c.json({ error: 'Already played or playing' }, 400)
  }

  const playback = await startTrackPlayback(request.track_id)
  if (!playback.ok) {
    request.status = 'failed'
    return c.json({ error: playback.error }, playback.status)
  }

  request.status = 'playing'
  return c.json({ success: true, message: 'Playback started', playback })
})

export default requestSong