import { Hono } from 'hono'
import { userSpotifyFetch, proxyJson, errorStatus } from './client'

const me = new Hono()

me.get('/', async (c) => {
  try {
    return await proxyJson(c, await userSpotifyFetch('/me'))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default me
