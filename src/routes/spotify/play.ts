import { Hono, type Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { userSpotifyFetch, errorStatus } from './client'
import { recordPlay, getPlayLog, getPlaybackState } from '../../db'

const play = new Hono()

type SpotifyDevice = { id?: string; is_active?: boolean; is_restricted?: boolean; name?: string }

async function spotifyFailure(c: Context, res: Response) {
  let detail = res.statusText
  try {
    const data = (await res.json()) as { error?: { message?: string } }
    detail = data.error?.message || detail
  } catch { /* no body */ }
  if (res.status === 403 && /permission|scope/i.test(detail)) {
    detail = 'Permissions missing — click Connect to Spotify again to authorize playback.'
  }
  const status = res.status >= 400 && res.status < 600 ? (res.status as ContentfulStatusCode) : 502
  return c.json({ error: detail }, status)
}

// POST /spotify/play/:trackId?device_id=...&device_name=...
// Starts the track on the given player device (or picks the active / first
// unrestricted device when omitted so idle Spotify apps wake up), then logs to SQLite.
play.post('/:trackId', async (c) => {
  const trackId = c.req.param('trackId')
  let deviceId = c.req.query('device_id') || ''
  let deviceName = c.req.query('device_name') || null

  let res: Response
  try {
    if (!deviceId) {
      const devicesRes = await userSpotifyFetch('/me/player/devices')
      if (!devicesRes.ok) return spotifyFailure(c, devicesRes)
      const data = (await devicesRes.json()) as { devices?: SpotifyDevice[] }
      const list = data.devices || []
      const picked = list.find((d) => d.is_active && d.id) ?? list.find((d) => !d.is_restricted && d.id)
      if (!picked?.id) {
        return c.json({ error: 'No Spotify player device found. Open Spotify on a device and click Refresh Devices.' }, 404)
      }
      deviceId = picked.id
      deviceName = picked.name ?? null
    }

    res = await userSpotifyFetch(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uris: [`spotify:track:${trackId}`] }),
    })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }

  if (!res.ok) return spotifyFailure(c, res)

  // Spotify returns 204 with no body — fetch the track just for the ledger labels.
  let trackName: string | null = null
  let artists: string | null = null
  try {
    const trackRes = await userSpotifyFetch(`/tracks/${trackId}`)
    if (trackRes.ok) {
      const track = (await trackRes.json()) as { name?: string; artists?: { name?: string }[] }
      trackName = track.name ?? null
      artists = Array.isArray(track.artists) && track.artists.length ? track.artists.map((a) => a.name).join(', ') || null : null
    }
  } catch { /* labels are best-effort; the play itself already succeeded */ }

  recordPlay(trackId, trackName, artists, deviceId, deviceName)

  return c.json({ ok: true, track_id: trackId, device_id: deviceId, device_name: deviceName, played_at: new Date().toISOString() })
})

// The ledger: per-device now-playing (most recently updated first) plus the
// full play history.
play.get('/ledger', (c) => {
  return c.json({
    now_playing: getPlaybackState(),
    history: getPlayLog(),
  })
})

export default play
