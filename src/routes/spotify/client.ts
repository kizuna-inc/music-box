import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { saveSpotifySession, getSpotifySession, clearSpotifySession, savePkceState, loadPkceState } from '../../db'

export const CREDENTIALS_MISSING = 'Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET'
export const NOT_CONNECTED = 'Not connected. Use the Connect to Spotify button first.'

// Client-credentials token (catalog: search, track)
let token = ''
let tokenExpiry = 0

// Deduplicates concurrent refresh_token exchanges against SQLite-persisted session
let refreshInFlight: Promise<string> | null = null

export type TokenData = {
  access_token: string
  refresh_token?: string
  expires_in: number
  error?: string
  error_description?: string
}

export function clientBase64Url(value: string) {
  return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sha256Base64Url(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  return clientBase64Url(String.fromCharCode(...bytes))
}

// Backend credential storage: env vars win; otherwise credentials are read from
// and written to a local JSON file (default ~/.music-box/spotify-credentials.json).
// This is what makes the compiled binary work without a .env file.
// Resolved lazily so the SPOTIFY_CREDENTIAL_STORE override works at runtime.
function credentialStorePath(): string {
  return (
    process.env.SPOTIFY_CREDENTIAL_STORE ||
    join(homedir(), '.music-box', 'spotify-credentials.json')
  )
}

type StoredCredentials = { client_id?: string; client_secret?: string }

function readStoredCredentials(): StoredCredentials {
  try {
    return JSON.parse(readFileSync(credentialStorePath(), 'utf8')) as StoredCredentials
  } catch {
    return {}
  }
}

function resolveClientCredentials(): { clientId: string; clientSecret: string } {
  const clientId = process.env.SPOTIFY_CLIENT_ID || readStoredCredentials().client_id
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET || readStoredCredentials().client_secret
  if (!clientId || !clientSecret) {
    throw new Error(CREDENTIALS_MISSING)
  }
  return { clientId, clientSecret }
}

function storeClientCredentials(clientId: string, clientSecret: string) {
  const path = credentialStorePath()
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ client_id: clientId, client_secret: clientSecret }, null, 2))
}

export { storeClientCredentials, readStoredCredentials, resolveClientCredentials }

// The authorize URL is unauthenticated, so it only needs the client_id (env,
// else the stored file). The token exchange is where the secret is required.
export function resolveClientId(): string | null {
  return process.env.SPOTIFY_CLIENT_ID || readStoredCredentials().client_id || null
}

function credentialsGuard() {
  return resolveClientCredentials()
}

export async function postToken(body: Record<string, string>) {
  const { clientId, clientSecret } = credentialsGuard()

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(body),
  })
  const data = (await res.json()) as TokenData
  if (!res.ok || !data.access_token) {
    throw new Error(`Spotify token error: ${data.error_description || data.error || res.statusText}`)
  }
  return data
}

async function getAccessToken() {
  const now = Date.now()
  if (token && now < tokenExpiry) return token

  const data = await postToken({ grant_type: 'client_credentials' })
  token = data.access_token
  tokenExpiry = now + (data.expires_in - 60) * 1000
  return token
}

export function storeUserToken(data: TokenData) {
  const expiresAt = Date.now() + (data.expires_in - 60) * 1000
  saveSpotifySession(data.access_token, data.refresh_token ?? null, expiresAt)
}

function refreshUserToken(refreshToken: string): Promise<string> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const data = await postToken({ grant_type: 'refresh_token', refresh_token: refreshToken })
        storeUserToken(data)
        return data.access_token
      } catch (err) {
        if (err instanceof Error && /invalid_grant|revoked/i.test(err.message)) {
          clearSpotifySession()
          throw new Error(NOT_CONNECTED)
        }
        throw err
      } finally {
        refreshInFlight = null
      }
    })()
  }
  return refreshInFlight
}

export async function getUserToken(): Promise<string> {
  const session = getSpotifySession()
  if (!session) throw new Error(NOT_CONNECTED)
  if (session.access_token && Date.now() < session.expires_at) return session.access_token
  if (session.refresh_token) return refreshUserToken(session.refresh_token)
  clearSpotifySession()
  throw new Error(NOT_CONNECTED)
}

// Client-credentials fetch (search, tracks, etc.)
export async function spotifyFetch(path: string, query?: Record<string, string>) {
  const tok = await getAccessToken()
  const url = new URL(`https://api.spotify.com/v1${path}`)
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v) url.searchParams.set(k, v)
    }
  }

  return fetch(url.toString(), {
    headers: { Authorization: `Bearer ${tok}` },
  })
}

// User fetch (me, player, queue, etc.) - supports auto-refresh on 401
export async function userSpotifyFetch(path: string, init: RequestInit = {}) {
  const tok = await getUserToken()
  const method = init.method?.toUpperCase() || 'GET'
  const hasBody = init.body !== undefined && init.body !== null
  const headers: Record<string, string> = {
    ...init.headers as Record<string, string>,
    Authorization: `Bearer ${tok}`,
  }
  // For queue endpoint POST with empty body, Spotify requires Content-Length: 0
  if (!init.body && (init.method === 'POST' || init.method === 'PUT') && path.includes('/queue')) {
    headers['Content-Length'] = '0'
  }
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers,
  })
  if (res.status === 401) {
    const session = getSpotifySession()
    if (session?.refresh_token) {
      const freshTok = await refreshUserToken(session.refresh_token)
      return fetch(`https://api.spotify.com/v1${path}`, {
        ...init,
        headers: {
          ...init.headers as Record<string, string>,
          Authorization: `Bearer ${freshTok}`,
        },
      })
    }
    clearSpotifySession()
  }
  return res
}


// Pass through upstream Spotify JSON with its status code. Spotify returns
// objects/arrays; a non-object body is surfaced as an error envelope instead.
export async function proxyJson(c: Context, res: Response) {
  const text = await res.text()
  console.log('Spotify response:', res.status, text)
  if (!text) {
    return c.json({ error: 'Empty response from Spotify' }, res.status as ContentfulStatusCode)
  }
  try {
    const data = JSON.parse(text)
    if (data && typeof data === 'object') {
      // Check for Spotify error response
      if (data.error) {
        const error = data.error
        let message = error.message || 'Spotify API error'
        if (error.reason === 'NO_ACTIVE_DEVICE') {
          message = 'No active device found. Open Spotify on a device and try again.'
        } else if (error.reason === 'PREMIUM_REQUIRED') {
          message = 'Spotify Premium is required for this operation.'
        } else if (error.reason === 'INVALID_URI') {
          message = 'Invalid track URI.'
        }
        return c.json({ error: message }, res.status as ContentfulStatusCode)
      }
      return c.json(data, res.status as ContentfulStatusCode)
    }
    return c.json({ error: `Unexpected Spotify response: ${text}` }, 502)
  } catch {
    // Handle Spotify error tokens (non-JSON error responses)
    if (text.match(/^[A-Za-z0-9_-]{20,}$/)) {
      return c.json({ error: 'Spotify API error: insufficient permissions or invalid token. Try reconnecting to Spotify.' }, 403)
    }
    return c.json({ error: `Non-JSON response from Spotify: ${text}` }, 502)
  }
}

// Map errors to HTTP status: 500 for missing server credentials, 401 when the
// user session is missing, 502 for upstream Spotify failures.
export function errorStatus(err: unknown): ContentfulStatusCode {
  const msg = err instanceof Error ? err.message : ''
  if (msg.startsWith(CREDENTIALS_MISSING)) return 500
  if (msg.startsWith(NOT_CONNECTED)) return 401
  return 502
}

export function setPkceState(verifier: string, state: string) {
  savePkceState(verifier, state)
}

export function getPkceState() {
  return loadPkceState()
}