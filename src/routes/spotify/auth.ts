import { Hono, type Context } from 'hono'
import { setPkceState, getPkceState, postToken, storeUserToken, clientBase64Url, sha256Base64Url, resolveClientId } from './client'

const auth = new Hono()

function requestUrl(c: Context, path: string): URL {
  const url = new URL(path, c.req.url)
  const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim()
  if (proto) url.protocol = `${proto}:`
  const host = c.req.header('x-forwarded-host')?.split(',')[0]?.trim()
  if (host) url.host = host
  return url
}

// Spotify forbids `localhost` redirect URIs for loopback; rewrite to 127.0.0.1.
function callbackUri(c: Context): string {
  const url = requestUrl(c, '/spotify/auth/callback')
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1'
  return url.toString()
}

// PKCE authorize step: store verifier + state, then 302 the browser to Spotify.
auth.get('/url', async (c) => {
  const clientId = resolveClientId()
  if (!clientId) return c.json({ error: 'Missing SPOTIFY_CLIENT_ID' }, 500)

  const pkceVerifier = clientBase64Url(
    Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join(''),
  )
  const authState = crypto.randomUUID()
  setPkceState(pkceVerifier, authState)

  const url = new URL('https://accounts.spotify.com/authorize')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', callbackUri(c))
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('code_challenge', await sha256Base64Url(pkceVerifier))
  url.searchParams.set('state', authState)
  url.searchParams.set('scope', 'user-read-private user-read-email user-read-playback-state user-modify-playback-state streaming playlist-read-private playlist-read-collaborative')

  return c.redirect(url.toString(), 302)
})

// 302 back to the dashboard, tagging it with the outcome. The success marker
// is set as `connected=1` only on a clean token exchange.
function redirectToDashboard(c: Context, outcome: 'ok' | string) {
  const target = requestUrl(c, '/dashboard')
  if (outcome === 'ok') {
    target.searchParams.set('connected', '1')
  } else {
    target.searchParams.set('connect_error', outcome)
  }
  return c.redirect(target.toString(), 302)
}

// OAuth redirect target: exchange the code, store the user token, then 302 the
// browser back to the dashboard (which re-reads /me on load — no polling).
auth.get('/callback', async (c) => {
  // Spotify sends ?error=... (e.g. access_denied, invalid_scope) when the user
  // rejects or the flow fails — there is no code to exchange in that case.
  const error = c.req.query('error')
  if (error) {
    const detail = c.req.query('error_description')
    return redirectToDashboard(c, `Spotify returned an error: ${error}${detail ? ` - ${detail}` : ''}`)
  }
  const code = c.req.query('code')
  const state = c.req.query('state')
  if (!code) return redirectToDashboard(c, 'Connect failed: Spotify sent no authorization code.')
  const { pkceVerifier, authState } = getPkceState()
  if (!authState || state !== authState) return redirectToDashboard(c, 'Connect failed: state mismatch. Start a fresh connection and try again.')
  try {
    const data = await postToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUri(c),
      code_verifier: pkceVerifier,
    })
    storeUserToken(data)
    setPkceState('', '')
    return redirectToDashboard(c, 'ok')
  } catch (err) {
    return redirectToDashboard(c, `Connect failed: ${err instanceof Error ? err.message : 'unknown error'}`)
  }
})

export default auth
