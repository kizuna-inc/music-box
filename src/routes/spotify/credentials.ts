import { Hono } from 'hono'
import { readStoredCredentials, storeClientCredentials } from './client'

const credentials = new Hono()

// Report which credentials the backend currently resolves (env > stored file).
// Never returns the secret itself.
credentials.get('/', (c) => {
  const stored = readStoredCredentials()
  const hasEnv = Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET)
  return c.json({
    source: hasEnv ? 'env' : stored.client_id && stored.client_secret ? 'stored' : 'none',
    hasClientSecret: hasEnv || Boolean(stored.client_id && stored.client_secret),
  })
})

// Persist credentials in the backend store so the compiled binary can connect
// without a .env file.
credentials.post('/', async (c) => {
  const data = await c.req.json<{ client_id?: unknown; client_secret?: unknown }>()
  const clientId = typeof data.client_id === 'string' ? data.client_id.trim() : ''
  const clientSecret = typeof data.client_secret === 'string' ? data.client_secret.trim() : ''
  if (!clientId || !clientSecret) {
    return c.json({ error: 'client_id and client_secret are required' }, 400)
  }
  storeClientCredentials(clientId, clientSecret)
  return c.json({ ok: true })
})

export default credentials
