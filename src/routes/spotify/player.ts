import { Hono } from 'hono'
import { userSpotifyFetch, proxyJson, errorStatus } from './client'

const player = new Hono()

// GET /spotify/player - Get current playback state
player.get('/', async (c) => {
  try {
    return await proxyJson(c, await userSpotifyFetch('/me/player'))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// GET /spotify/player/currently-playing - Get currently playing track
player.get('/currently-playing', async (c) => {
  try {
    const res = await userSpotifyFetch('/me/player/currently-playing')
    if (res.status === 204) return c.body(null, 204)
    const data = await res.json().catch(() => null)
    if (res.ok && data && typeof data === 'object') {
      data.image = data.item?.album?.images?.[0]?.url ?? null
    }
    return c.json(data, res.status as any)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/play - Start/resume playback
player.put('/play', async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}))
    const res = await userSpotifyFetch('/me/player/play', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/pause - Pause playback
player.put('/pause', async (c) => {
  try {
    const res = await userSpotifyFetch('/me/player/pause', { method: 'PUT' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// POST /spotify/player/next - Skip to next track
player.post('/next', async (c) => {
  try {
    const res = await userSpotifyFetch('/me/player/next', { method: 'POST' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// POST /spotify/player/previous - Skip to previous track
player.post('/previous', async (c) => {
  try {
    const res = await userSpotifyFetch('/me/player/previous', { method: 'POST' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/seek - Seek to position
player.put('/seek', async (c) => {
  try {
    const { position_ms } = await c.req.json()
    if (typeof position_ms !== 'number') {
      return c.json({ error: 'position_ms is required' }, 400)
    }
    const res = await userSpotifyFetch(`/me/player/seek?position_ms=${position_ms}`, { method: 'PUT' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/volume - Set volume
player.put('/volume', async (c) => {
  try {
    const { volume_percent } = await c.req.json()
    if (typeof volume_percent !== 'number' || volume_percent < 0 || volume_percent > 100) {
      return c.json({ error: 'volume_percent (0-100) is required' }, 400)
    }
    const res = await userSpotifyFetch(`/me/player/volume?volume_percent=${volume_percent}`, { method: 'PUT' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/repeat - Set repeat mode
player.put('/repeat', async (c) => {
  try {
    const { state } = await c.req.json() // 'off', 'track', 'context'
    if (!['off', 'track', 'context'].includes(state)) {
      return c.json({ error: 'state must be off, track, or context' }, 400)
    }
    const res = await userSpotifyFetch(`/me/player/repeat?state=${state}`, { method: 'PUT' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/shuffle - Toggle shuffle
player.put('/shuffle', async (c) => {
  try {
    const { state } = await c.req.json() // true/false
    if (typeof state !== 'boolean') {
      return c.json({ error: 'state (boolean) is required' }, 400)
    }
    const res = await userSpotifyFetch(`/me/player/shuffle?state=${state}`, { method: 'PUT' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// PUT /spotify/player/transfer - Transfer playback to device
player.put('/transfer', async (c) => {
  try {
    const { device_ids, play } = await c.req.json()
    if (!Array.isArray(device_ids) || !device_ids.length) {
      return c.json({ error: 'device_ids array is required' }, 400)
    }
    const res = await userSpotifyFetch('/me/player', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_ids, play: play ?? true })
    })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default player