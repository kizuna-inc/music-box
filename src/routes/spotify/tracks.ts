import { Hono } from 'hono'
import { spotifyFetch, proxyJson, errorStatus } from './client'

const tracks = new Hono()

tracks.get('/:id', async (c) => {
  const id = c.req.param('id')
  try {
    return await proxyJson(c, await spotifyFetch(`/tracks/${id}`))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default tracks
