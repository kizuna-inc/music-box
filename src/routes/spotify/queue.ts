import { Hono } from 'hono'
import { userSpotifyFetch, proxyJson, errorStatus } from './client'
import { getDb } from '../../db'

const queue = new Hono()

let lastQueueFetch = 0
const QUEUE_RATE_LIMIT_MS = 5_000

// GET /spotify/queue - Get current queue (rate-limited to 1 req / 5s)
queue.get('/', async (c) => {
  const now = Date.now()
  const elapsed = now - lastQueueFetch
  if (elapsed < QUEUE_RATE_LIMIT_MS) {
    const retryAfter = Math.ceil((QUEUE_RATE_LIMIT_MS - elapsed) / 1000)
    c.header('Retry-After', String(retryAfter))
    return c.json({ error: `Rate limit exceeded. Try again in ${retryAfter}s` }, 429)
  }
  lastQueueFetch = now
  try {
    return await proxyJson(c, await userSpotifyFetch('/me/player/queue'))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

async function enqueueTrack(c: any) {
  try {
    const { uri, device_id } = await c.req.json()
    if (!uri) {
      return c.json({ error: 'uri is required' }, 400)
    }
    const params = new URLSearchParams({ uri })
    if (device_id) params.set('device_id', device_id)
    // Spotify queue endpoint expects URI as query param
    const res = await userSpotifyFetch('/me/player/queue?' + params.toString(), { method: 'POST' })
    if (res.status === 204) return c.json({ success: true })
    return await proxyJson(c, res)
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
}

// POST /spotify/queue - Add item to queue
queue.post('/', enqueueTrack)

// POST /spotify/queue/next - Add item to top of queue (plays next after current track)
queue.post('/next', enqueueTrack)

// SQLite-backed playlist functions
function generatePlaylistId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '_' + Date.now().toString(36)
}

function createPlaylist(name: string) {
  const id = generatePlaylistId(name)
  const now = new Date().toISOString()
  getDb().query('INSERT INTO playlists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, name.trim(), now, now)
  return { id, name: name.trim(), tracks: [], created_at: now, updated_at: now }
}

function getPlaylist(id: string) {
  const playlist = getDb().query('SELECT * FROM playlists WHERE id = ?').get(id) as { id: string; name: string; created_at: string; updated_at: string } | null
  if (!playlist) return null
  const tracks = getDb().query('SELECT * FROM playlist_tracks WHERE playlist_id = ? ORDER BY position, id').all(id) as Array<{
    uri: string; name: string; artists: string; album: string; duration_ms: number
  }>
  return { ...playlist, tracks }
}

function getPlaylists() {
  return getDb().query('SELECT id, name, created_at, updated_at FROM playlists ORDER BY updated_at DESC').all() as Array<{ id: string; name: string; created_at: string; updated_at: string }>
}

function updatePlaylistName(id: string, name: string) {
  const now = new Date().toISOString()
  getDb().query('UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), now, id)
  return { ...getPlaylist(id), name: name.trim(), updated_at: now }
}

function deletePlaylist(id: string) {
  getDb().query('DELETE FROM playlists WHERE id = ?').run(id)
}

function addTrackToPlaylist(id: string, track: { uri: string; name: string; artists: string; album: string; duration_ms: number }) {
  const now = new Date().toISOString()
  const pos = (getDb().query('SELECT COALESCE(MAX(position), -1) + 1 as pos FROM playlist_tracks WHERE playlist_id = ?').get(id) as { pos: number })?.pos || 0
  getDb().query(
    `INSERT INTO playlist_tracks (playlist_id, uri, name, artists, album, duration_ms, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, track.uri, track.name, track.artists, track.album, track.duration_ms, pos, now)
  getDb().query('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id)
}

function removeTrackFromPlaylist(id: string, uri: string) {
  getDb().query('DELETE FROM playlist_tracks WHERE playlist_id = ? AND uri = ?').run(id, uri)
  const now = new Date().toISOString()
  getDb().query('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id)
}

function reorderPlaylistTracks(id: string, fromIndex: number, toIndex: number) {
  const tracks = getDb().query('SELECT id, uri FROM playlist_tracks WHERE playlist_id = ? ORDER BY position, id').all(id) as Array<{ id: number; uri: string }>
  if (fromIndex < 0 || fromIndex >= tracks.length || toIndex < 0 || toIndex >= tracks.length) return null
  const track = tracks.splice(fromIndex, 1)[0]
  tracks.splice(toIndex, 0, track)
  tracks.forEach((t, i) => {
    getDb().query('UPDATE playlist_tracks SET position = ? WHERE id = ?').run(i, t.id)
  });
  const now = new Date().toISOString()
  getDb().query('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id)
  return getPlaylist(id)
}

// Spotify playlist import
async function importSpotifyPlaylist(playlistUrlOrId: string, customName?: string) {
  const match = playlistUrlOrId.match(/playlist\/([a-zA-Z0-9]+)/)
  const playlistId = match ? match[1] : playlistUrlOrId

  const infoRes = await userSpotifyFetch(`/playlists/${playlistId}`)
  if (!infoRes.ok) {
    const err = await infoRes.json()
    throw new Error(err.error?.message || 'Failed to fetch Spotify playlist')
  }
  const playlistInfo = await infoRes.json()

  let tracks: any[] = []
  let nextUrl = `/playlists/${playlistId}/tracks?limit=100`
  while (nextUrl) {
    const tracksRes = await userSpotifyFetch(nextUrl)
    if (!tracksRes.ok) break
    const tracksData = await tracksRes.json()
    tracks.push(...tracksData.items)
    nextUrl = tracksData.next ? tracksData.next.replace('https://api.spotify.com/v1', '') : null
  }

  const name = customName || playlistInfo.name
  const playlist = createPlaylist(name)

  for (const item of tracks) {
    const t = item.track
    if (!t || !t.uri) continue
    addTrackToPlaylist(playlist.id, {
      uri: t.uri,
      name: t.name,
      artists: t.artists?.map((a: any) => a.name).join(', ') || '',
      album: t.album?.name || '',
      duration_ms: t.duration_ms || 0
    })
  }

  return getPlaylist(playlist.id)
}

// GET /spotify/playlists - List all playlists
queue.get('/playlists', (c) => {
  return c.json({ playlists: getPlaylists() })
})

// GET /spotify/playlists/:id - Get specific playlist
queue.get('/playlists/:id', (c) => {
  const id = c.req.param('id')
  const playlist = getPlaylist(id)
  if (!playlist) {
    return c.json({ error: 'Playlist not found' }, 404)
  }
  return c.json({ playlist })
})

// POST /spotify/playlists - Create new playlist
queue.post('/playlists', async (c) => {
  try {
    const { name } = await c.req.json()
    if (!name || !name.trim()) {
      return c.json({ error: 'Playlist name is required' }, 400)
    }
    const playlist = createPlaylist(name)
    return c.json({ playlist })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})

// PUT /spotify/playlists/:id - Update playlist (rename)
queue.put('/playlists/:id', async (c) => {
  try {
    const id = c.req.param('id')
    const { name } = await c.req.json()
    if (!name || !name.trim()) {
      return c.json({ error: 'Playlist name is required' }, 400)
    }
    const playlist = getPlaylist(id)
    if (!playlist) {
      return c.json({ error: 'Playlist not found' }, 404)
    }
    const updated = updatePlaylistName(id, name)
    return c.json({ playlist: updated })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})

// DELETE /spotify/playlists/:id - Delete playlist
queue.delete('/playlists/:id', (c) => {
  const id = c.req.param('id')
  const playlist = getPlaylist(id)
  if (!playlist) {
    return c.json({ error: 'Playlist not found' }, 404)
  }
  deletePlaylist(id)
  return c.json({ success: true })
})

// POST /spotify/playlists/import - Import from Spotify playlist link
queue.post('/playlists/import', async (c) => {
  try {
    const { url, name } = await c.req.json()
    if (!url) {
      return c.json({ error: 'Spotify playlist URL or ID is required' }, 400)
    }
    const playlist = await importSpotifyPlaylist(url, name)
    return c.json({ playlist })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})

// POST /spotify/playlists/:id/add - Add track to playlist
queue.post('/playlists/:id/add', async (c) => {
  try {
    const id = c.req.param('id')
    const { uri, name, artists, album, duration_ms } = await c.req.json()
    if (!uri) {
      return c.json({ error: 'uri is required' }, 400)
    }
    const playlist = getPlaylist(id)
    if (!playlist) {
      return c.json({ error: 'Playlist not found' }, 404)
    }
    addTrackToPlaylist(id, { uri, name: name || '', artists: artists || '', album: album || '', duration_ms: duration_ms || 0 })
    return c.json({ playlist: getPlaylist(id) })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})

// POST /spotify/playlists/:id/remove - Remove track from playlist
queue.post('/playlists/:id/remove', async (c) => {
  try {
    const id = c.req.param('id')
    const { uri } = await c.req.json()
    if (!uri) {
      return c.json({ error: 'uri is required' }, 400)
    }
    const playlist = getPlaylist(id)
    if (!playlist) {
      return c.json({ error: 'Playlist not found' }, 404)
    }
    removeTrackFromPlaylist(id, uri)
    return c.json({ playlist: getPlaylist(id) })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})

// POST /spotify/playlists/:id/reorder - Reorder tracks
queue.post('/playlists/:id/reorder', async (c) => {
  try {
    const id = c.req.param('id')
    const { fromIndex, toIndex } = await c.req.json()
    if (typeof fromIndex !== 'number' || typeof toIndex !== 'number') {
      return c.json({ error: 'fromIndex and toIndex are required' }, 400)
    }
    const playlist = reorderPlaylistTracks(id, fromIndex, toIndex)
    if (!playlist) {
      return c.json({ error: 'Invalid index' }, 400)
    }
    return c.json({ playlist })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})

queue.post('/playlists/:id/play', async (c) => {
  try {
    const id = c.req.param('id')
    const { device_id, shuffle } = await c.req.json()
    const playlist = getPlaylist(id)
    if (!playlist || !playlist.tracks.length) {
      return c.json({ error: 'Playlist is empty' }, 400)
    }

    // Fisher-Yates shuffle for unbiased shuffling
    const tracks = shuffle
      ? (() => {
          const arr = [...playlist.tracks]
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            ;[arr[i], arr[j]] = [arr[j], arr[i]]
          }
          return arr
        })()
      : playlist.tracks

    const firstTrack = tracks[0]
    const playRes = await userSpotifyFetch('/me/player/play', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uris: [firstTrack.uri],
        ...(device_id ? { device_id } : {})
      })
    })

    if (playRes.status !== 204) {
      const err = await playRes.json()
      return c.json({ error: err.error?.message || 'Failed to start playback' }, playRes.status as 400 | 401 | 403 | 404 | 500 | 502)
    }

    let queued = 1
    const failed: string[] = []
    for (let i = 1; i < tracks.length; i++) {
      const params = new URLSearchParams({ uri: tracks[i].uri })
      if (device_id) params.set('device_id', device_id)
      const queueRes = await userSpotifyFetch('/me/player/queue?' + params.toString(), { method: 'POST' })
      if (queueRes.status === 204) {
        queued++
      } else {
        failed.push(tracks[i].uri)
      }
      // Small delay to avoid rate limiting
      const { promise, resolve } = Promise.withResolvers<void>()
      setTimeout(resolve, 50)
      await promise
    }

    return c.json({ success: true, queued, total: tracks.length, failed: failed.length ? failed : undefined })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Unknown error' }, errorStatus(err))
  }
})

export default queue