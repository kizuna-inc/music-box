import { Hono } from 'hono'
import { userSpotifyFetch, proxyJson, errorStatus, getUserToken } from './client'

const webPlayback = new Hono()

// GET /spotify/web-playback/token - Get a token with streaming scope for Web Playback SDK
webPlayback.get('/token', async (c) => {
  try {
    // The user token already has streaming scope if properly authorized
    const token = await getUserToken()
    return c.json({ access_token: token })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

// GET /spotify/web-playback/player-state - Get current player state from Web Playback SDK
// This is a pass-through to the browser, so we just return the last known state from the API as fallback
webPlayback.get('/player-state', async (c) => {
  try {
    return await proxyJson(c, await userSpotifyFetch('/me/player'))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default webPlayback