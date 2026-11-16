import { describe, expect, it } from 'bun:test'
import { unlinkSync } from 'node:fs'
import app from '../index'
import { storeUserToken } from './spotify/client'

process.env.MUSIC_BOX_DB = ':memory:'

describe('Dashboard', () => {
  it('serves dashboard HTML at / and /dashboard', async () => {
    const resHome = await app.request('/')
    expect(resHome.status).toBe(200)
    expect(resHome.headers.get('content-type')).toContain('text/html')

    const resDash = await app.request('/dashboard')
    expect(resDash.status).toBe(200)
    expect(resDash.headers.get('content-type')).toContain('text/html')
    const html = await resDash.text()
    expect(html).toContain('<ul id="output" class="result-list">')
    expect(html).toContain('<link rel="stylesheet" href="/dashboard.css">')
    expect(html).toContain('<script src="/dashboard.js"></script>')

    const resCss = await app.request('/dashboard.css')
    expect(resCss.status).toBe(200)
    expect(resCss.headers.get('content-type')).toContain('text/css')
    expect(await resCss.text()).toContain('#24273a')

    const resJs = await app.request('/dashboard.js')
    expect(resJs.status).toBe(200)
    expect(resJs.headers.get('content-type')).toContain('javascript')
    expect(await resJs.text()).toContain('renderDevices')
  })
})

describe('Spotify routes', () => {
  it('returns 400 when search query missing', async () => {
    const res = await app.request('/spotify/search')
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json).toEqual({ error: 'Missing query parameter q' })
  })

  it('returns 500 when credentials missing', async () => {
    process.env.SPOTIFY_CREDENTIAL_STORE = '/tmp/music-box-credentials-nonexistent.json'
    delete process.env.SPOTIFY_CLIENT_ID
    delete process.env.SPOTIFY_CLIENT_SECRET
    const res = await app.request('/spotify/search?q=test')
    expect(res.status).toBe(500)
    const json = await res.json()
    expect(json).toEqual({ error: 'Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET' })
    delete process.env.SPOTIFY_CREDENTIAL_STORE
  })

  it('returns 401 for /me when no user session', async () => {
    const res = await app.request('/spotify/me')
    expect(res.status).toBe(401)
    const json = await res.json()
    expect(json.error).toContain('Not connected')
  })

  it('returns 401 for player devices when no user session', async () => {
    const res = await app.request('/spotify/me/player/devices')
    expect(res.status).toBe(401)
    const json = await res.json()
    expect(json.error).toContain('Not connected')
  })

  it('302s to Spotify with an S256 PKCE challenge and 127.0.0.1 callback URI from /auth/url', async () => {
    process.env.SPOTIFY_CLIENT_ID = 'test-client'
    const res = await app.request('http://localhost:3000/spotify/auth/url')
    expect(res.status).toBe(302)
    const url = new URL(res.headers.get('location')!)
    expect(url.hostname).toBe('accounts.spotify.com')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('code_challenge')).toHaveLength(43)
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:3000/spotify/auth/callback')
    expect(url.searchParams.get('scope')).toContain('user-read-private')
    expect(url.searchParams.get('scope')).toContain('user-modify-playback-state')
  })

  it('redirects the OAuth callback back to the dashboard on state mismatch', async () => {
    const res = await app.request('/spotify/auth/callback?code=fake&state=bogus')
    expect(res.status).toBe(302)
    const location = new URL(res.headers.get('location')!)
    expect(location.pathname).toBe('/dashboard')
    expect(decodeURIComponent(location.searchParams.get('connect_error')!)).toContain('state mismatch')
  })

  it('redirects the OAuth callback back to the dashboard when code is missing', async () => {
    const res = await app.request('/spotify/auth/callback')
    expect(res.status).toBe(302)
    const location = new URL(res.headers.get('location')!)
    expect(location.pathname).toBe('/dashboard')
    expect(decodeURIComponent(location.searchParams.get('connect_error')!)).toContain('no authorization code')
  })

  it('redirects the OAuth callback with a Spotify error on the dashboard', async () => {
    const res = await app.request('/spotify/auth/callback?error=access_denied&error_description=The+user+denied+the+request.')
    expect(res.status).toBe(302)
    const location = new URL(res.headers.get('location')!)
    expect(location.pathname).toBe('/dashboard')
    expect(decodeURIComponent(location.searchParams.get('connect_error')!)).toContain('access_denied')
    expect(decodeURIComponent(location.searchParams.get('connect_error')!)).toContain('The user denied the request.')
  })

  it('stores credentials in the backend and resolves them without env', async () => {
    const storePath = '/tmp/music-box-credentials-test.json'
    process.env.SPOTIFY_CREDENTIAL_STORE = storePath
    delete process.env.SPOTIFY_CLIENT_ID
    delete process.env.SPOTIFY_CLIENT_SECRET
    try {
      const before = await app.request('/spotify/credentials')
      expect(await before.json()).toEqual({ source: 'none', hasClientSecret: false })

      // Stored credentials let the authorize URL build even with no env vars
      const noCredsUrl = await app.request('/spotify/auth/url')
      expect(noCredsUrl.status).toBe(500)

      const bad = await app.request('/spotify/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: 'stored-client' }),
      })
      expect(bad.status).toBe(400)

      const save = await app.request('/spotify/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: 'stored-client', client_secret: 'stored-secret' }),
      })
      expect(save.status).toBe(200)
      expect(await save.json()).toEqual({ ok: true })

      const after = await app.request('/spotify/credentials')
      expect(await after.json()).toEqual({ source: 'stored', hasClientSecret: true })

      const url = await app.request('/spotify/auth/url')
      expect(url.status).toBe(302)
      expect(new URL(url.headers.get('location')!).searchParams.get('client_id')).toBe('stored-client')
    } finally {
      try { unlinkSync(storePath) } catch { /* not written */ }
      delete process.env.SPOTIFY_CREDENTIAL_STORE
    }
  })
})

describe('Playback ledger (SQLite)', () => {
  const dbPath = '/tmp/music-box-play-test.sqlite'
  let originalFetch: typeof fetch

  it('records a play on the requested device and serves the ledger', async () => {
    process.env.MUSIC_BOX_DB = dbPath
    originalFetch = globalThis.fetch
    storeUserToken({
      access_token: 'test-user-token',
      expires_in: 3600,
      refresh_token: 'test-refresh',
    })
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/me/player/play?device_id=dev-1')) {
        return new Response(null, { status: 204 })
      }
      if (url.includes('/tracks/test-track-123')) {
        return Response.json({ name: 'Test Track', artists: [{ name: 'Test Artist' }] })
      }
      throw new Error('unexpected fetch: ' + url)
    }) as unknown as typeof fetch
    try {
      const res = await app.request('/spotify/play/test-track-123?device_id=dev-1&device_name=Test+Speaker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.ok).toBe(true)
      expect(body.device_id).toBe('dev-1')

      const ledger = await app.request('/spotify/play/ledger')
      expect(ledger.status).toBe(200)
      const data = await ledger.json()
      expect(data.now_playing).toHaveLength(1)
      expect(data.now_playing[0].track_id).toBe('test-track-123')
      expect(data.now_playing[0].device_id).toBe('dev-1')
      expect(data.now_playing[0].track_name).toBe('Test Track')
      expect(data.history[0].artists).toBe('Test Artist')
      expect(data.now_playing[0].device_name).toBe('Test Speaker')

      // Omitting device_id wakes up an idle (is_active: false) unrestricted device
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/me/player/devices')) {
          return Response.json({ devices: [{ id: 'idle-mac', name: 'MacBook Pro', is_active: false, is_restricted: false }] })
        }
        if (url.includes('/me/player/play?device_id=idle-mac')) {
          return new Response(null, { status: 204 })
        }
        if (url.includes('/tracks/idle-track-456')) {
          return Response.json({ name: 'Idle Wake', artists: [{ name: 'Artist Two' }] })
        }
        throw new Error('unexpected fetch: ' + url)
      }) as unknown as typeof fetch

      const idleRes = await app.request('/spotify/play/idle-track-456', { method: 'POST' })
      expect(idleRes.status).toBe(200)
      expect(await idleRes.json()).toMatchObject({ ok: true, device_id: 'idle-mac', device_name: 'MacBook Pro' })

      // Missing user-modify-playback-state scope surfaces a clear 403 reconnect error
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: { status: 403, message: 'Permissions missing' } }), { status: 403 })
      ) as unknown as typeof fetch

      const permRes = await app.request('/spotify/play/idle-track-456?device_id=idle-mac', { method: 'POST' })
      expect(permRes.status).toBe(403)
      expect((await permRes.json()).error).toContain('Connect to Spotify again')

      // Session + expired token refresh survive closing and reopening SQLite on disk
      storeUserToken({ access_token: 'expired-tok', expires_in: -10, refresh_token: 'persisted-refresh' })
      process.env.MUSIC_BOX_DB = ':memory:'
      await app.request('/spotify/me') // forces reopen onto :memory: (401)
      process.env.MUSIC_BOX_DB = dbPath // reopens disk SQLite with persisted refresh_token
      process.env.SPOTIFY_CLIENT_ID = 'test-client'
      process.env.SPOTIFY_CLIENT_SECRET = 'test-secret'

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url === 'https://accounts.spotify.com/api/token') {
          expect(String(init?.body)).toContain('grant_type=refresh_token')
          expect(String(init?.body)).toContain('refresh_token=persisted-refresh')
          return Response.json({ access_token: 'fresh-disk-tok', expires_in: 3600 })
        }
        if (url === 'https://api.spotify.com/v1/me') {
          expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer fresh-disk-tok')
          return Response.json({ id: 'kat', product: 'premium' })
        }
        throw new Error('unexpected fetch: ' + url)
      }) as unknown as typeof fetch

      const meRes = await app.request('/spotify/me')
      expect(meRes.status).toBe(200)
      expect(await meRes.json()).toEqual({ id: 'kat', product: 'premium' })
    } finally {
      globalThis.fetch = originalFetch
      process.env.MUSIC_BOX_DB = ':memory:'
      await app.request('/spotify/play/ledger') // closes dbPath handle before unlink
      for (const suffix of ['', '-wal', '-shm']) {
        try { unlinkSync(dbPath + suffix) } catch { /* not written */ }
      }
    }
  })
})
