import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { userSpotifyFetch, errorStatus } from './client'
import { recordPlay, syncPlaybackState, getPlayLog, getPlaybackState } from '../../db'

const play = new Hono()

type SpotifyDevice = { id?: string; is_active?: boolean; is_restricted?: boolean; name?: string }

export type StartPlaybackResult =
  | { ok: true; track_id: string; device_id: string; device_name: string | null; played_at: string }
  | { ok: false; status: ContentfulStatusCode; error: string }

async function resolveSpotifyError(res: Response): Promise<{ status: ContentfulStatusCode; error: string }> {
  let detail = res.statusText
  try {
    const data = (await res.json()) as { error?: { message?: string } }
    detail = data.error?.message || detail
  } catch { /* no body */ }
  if (res.status === 403 && /permission|scope/i.test(detail)) {
    detail = 'Permissions missing — click Connect to Spotify again to authorize playback.'
  }
  const status = res.status >= 400 && res.status < 600 ? (res.status as ContentfulStatusCode) : 502
  return { status, error: detail }
}

// Starts the track on the given player device (or picks the active / first
// unrestricted device when omitted so idle Spotify apps wake up), then logs to SQLite.
export async function startTrackPlayback(
  trackId: string,
  opts?: { deviceId?: string; deviceName?: string | null },
): Promise<StartPlaybackResult> {
  let deviceId = opts?.deviceId || ''
  let deviceName = opts?.deviceName ?? null

  let res: Response
  try {
    if (!deviceId) {
      const devicesRes = await userSpotifyFetch('/me/player/devices')
      if (!devicesRes.ok) {
        const failure = await resolveSpotifyError(devicesRes)
        return { ok: false, ...failure }
      }
      const data = (await devicesRes.json()) as { devices?: SpotifyDevice[] }
      const list = data.devices || []
      const picked = list.find((d) => d.is_active && d.id) ?? list.find((d) => !d.is_restricted && d.id)
      if (!picked?.id) {
        return {
          ok: false,
          status: 404,
          error: 'No Spotify player device found. Open Spotify on a device and click Refresh Devices.',
        }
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
    return { ok: false, status: errorStatus(err), error: err instanceof Error ? err.message : 'Unknown error' }
  }

  if (!res.ok) {
    const failure = await resolveSpotifyError(res)
    return { ok: false, ...failure }
  }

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

  return {
    ok: true,
    track_id: trackId,
    device_id: deviceId,
    device_name: deviceName,
    played_at: new Date().toISOString(),
  }
}

// POST /spotify/play/:trackId?device_id=...&device_name=...
play.post('/:trackId', async (c) => {
  const trackId = c.req.param('trackId')
  const deviceId = c.req.query('device_id') || ''
  const deviceName = c.req.query('device_name') || null
  const result = await startTrackPlayback(trackId, { deviceId, deviceName })
  if (!result.ok) {
    return c.json({ error: result.error }, result.status)
  }
  return c.json(result)
})

// The ledger: per-device now-playing (most recently updated first) plus the
// full play history. Syncs active Spotify playback into SQLite when connected.
play.get('/ledger', async (c) => {
  try {
    const res = await userSpotifyFetch('/me/player')
    if (res.ok && res.status !== 204) {
      const data = (await res.json()) as {
        device?: { id?: string }
        item?: { id?: string; name?: string; artists?: Array<{ name?: string }> }
      }
      const trackId = data.item?.id
      const deviceId = data.device?.id ?? ''
      if (trackId) {
        const artists = data.item?.artists?.map((a) => a.name).filter(Boolean).join(', ') || null
        syncPlaybackState(trackId, data.item?.name ?? null, artists, deviceId)
      }
    }
  } catch {
    // Ignore when no user session or Spotify is unreachable; return stored ledger.
  }
  return c.json({
    now_playing: getPlaybackState(),
    history: getPlayLog(),
  })
})

export default play
