import { Hono } from 'hono'

let token = ''
let tokenExpiry = 0

async function getAccessToken() {
  const now = Date.now()
  if (token && now < tokenExpiry) return token

  const clientId = process.env.SPOTIFY_CLIENT_ID
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    throw new Error('Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET')
  }

  const credentials = btoa(`${clientId}:${clientSecret}`)
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  })

  if (!res.ok) {
    throw new Error(`Spotify token error: ${res.statusText}`)
  }

  const data = (await res.json()) as { access_token: string; expires_in: number }
  token = data.access_token
  tokenExpiry = now + (data.expires_in - 60) * 1000
  return token
}

async function spotifyFetch(path: string, query?: Record<string, string>) {
  const token = await getAccessToken()
  const url = new URL(`https://api.spotify.com/v1${path}`)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v) url.searchParams.set(k, v)
    }
  }

  return fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  })
}

const spotify = new Hono()

spotify.get('/search', async (c) => {
  const q = c.req.query('q')
  if (!q) return c.json({ error: 'Missing query parameter q' }, 400)

  const type = c.req.query('type') || 'track'
  try {
    const res = await spotifyFetch('/search', { q, type })
    const data = await res.json()
    return c.json(data, res.status as any)
  } catch (err: any) {
    return c.json({ error: err.message }, 500)
  }
})

spotify.get('/tracks/:id', async (c) => {
  const id = c.req.param('id')
  try {
    const res = await spotifyFetch(`/tracks/${id}`)
    const data = await res.json()
    return c.json(data, res.status as any)
  } catch (err: any) {
    return c.json({ error: err.message }, 500)
  }
})

export default spotify
