import { Hono } from 'hono'
import { userSpotifyFetch, proxyJson, errorStatus } from './client'

const devices = new Hono()

// List the user's player devices
devices.get('/', async (c) => {
  try {
    return await proxyJson(c, await userSpotifyFetch('/me/player/devices'))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default devices
