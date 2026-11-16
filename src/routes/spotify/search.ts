import { Hono } from 'hono'
import { spotifyFetch, proxyJson, errorStatus } from './client'

const search = new Hono()

search.get('/', async (c) => {
  const q = c.req.query('q')
  if (!q) return c.json({ error: 'Missing query parameter q' }, 400)

  const type = c.req.query('type') || 'track'
  try {
    return await proxyJson(c, await spotifyFetch('/search', { q, type }))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default search
