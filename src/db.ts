import { join, dirname } from 'node:path'
import { mkdirSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { Database } from 'bun:sqlite'

// Play log + per-device now-playing state, kept in SQLite.
// Default ~/.music-box/music-box.sqlite; MUSIC_BOX_DB overrides the path (tests).
// Opened lazily so the override can be set before first use.
let db: Database | null = null
let currentDbPath = ''

export function getDb(): Database {
  const path = process.env.MUSIC_BOX_DB || join(homedir(), '.music-box', 'music-box.sqlite')
  if (!db || currentDbPath !== path) {
    if (db) {
      try { db.close() } catch { /* ignore */ }
    }
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true })
    }
    db = new Database(path, { create: true })
    currentDbPath = path
    if (path !== ':memory:') {
      try { chmodSync(path, 0o600) } catch { /* best-effort */ }
      db.exec('PRAGMA journal_mode = WAL;')
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS play_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        track_id TEXT NOT NULL,
        track_name TEXT,
        artists TEXT,
        device_id TEXT NOT NULL,
        device_name TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS playback_state (
        device_id TEXT PRIMARY KEY,
        track_id TEXT NOT NULL,
        track_name TEXT,
        artists TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS spotify_session (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        access_token TEXT NOT NULL,
        refresh_token TEXT,
        expires_at INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pkce_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        verifier TEXT NOT NULL,
        state TEXT NOT NULL
      );
    `)
  }
  return db
}

export type PlayLogRow = {
  track_id: string
  track_name: string | null
  artists: string | null
  device_id: string
  device_name: string | null
  created_at: string
}

export function recordPlay(
  trackId: string,
  trackName: string | null,
  artists: string | null,
  deviceId: string,
  deviceName: string | null,
) {
  const database = getDb()
  const now = new Date().toISOString()
  database
    .query('INSERT INTO play_log (track_id, track_name, artists, device_id, device_name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(trackId, trackName, artists, deviceId, deviceName, now)
  database
    .query(
      `INSERT INTO playback_state (device_id, track_id, track_name, artists, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET
         track_id = excluded.track_id,
         track_name = excluded.track_name,
         artists = excluded.artists,
         updated_at = excluded.updated_at`,
    )
    .run(deviceId, trackId, trackName, artists, now)
}

export function getPlayLog(limit = 50): PlayLogRow[] {
  return getDb()
    .query('SELECT track_id, track_name, artists, device_id, device_name, created_at FROM play_log ORDER BY id DESC LIMIT ?')
    .all(limit) as PlayLogRow[]
}

export function getPlaybackState(): PlayLogRow[] {
  return getDb()
    .query('SELECT track_id, track_name, artists, device_id, (SELECT device_name FROM play_log WHERE play_log.device_id = playback_state.device_id AND device_name IS NOT NULL ORDER BY id DESC LIMIT 1) AS device_name, updated_at AS created_at FROM playback_state ORDER BY updated_at DESC')
    .all() as PlayLogRow[]
}

export type SpotifySessionRow = {
  access_token: string
  refresh_token: string | null
  expires_at: number
}

export function saveSpotifySession(accessToken: string, refreshToken: string | null, expiresAt: number) {
  getDb()
    .query(
      `INSERT INTO spotify_session (id, access_token, refresh_token, expires_at, updated_at)
       VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         access_token = excluded.access_token,
         refresh_token = COALESCE(excluded.refresh_token, spotify_session.refresh_token),
         expires_at = excluded.expires_at,
         updated_at = excluded.updated_at`,
    )
    .run(accessToken, refreshToken, expiresAt, new Date().toISOString())
}

export function getSpotifySession(): SpotifySessionRow | null {
  return (
    (getDb()
      .query('SELECT access_token, refresh_token, expires_at FROM spotify_session WHERE id = 1')
      .get() as SpotifySessionRow | null) ?? null
  )
}

export function clearSpotifySession() {
  getDb().query('DELETE FROM spotify_session WHERE id = 1').run()
}

export function savePkceState(verifier: string, state: string) {
  getDb()
    .query(
      `INSERT INTO pkce_state (id, verifier, state) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET verifier = excluded.verifier, state = excluded.state`,
    )
    .run(verifier, state)
}

export function loadPkceState(): { pkceVerifier: string; authState: string } {
  const row = getDb()
    .query('SELECT verifier, state FROM pkce_state WHERE id = 1')
    .get() as { verifier: string; state: string } | null
  return { pkceVerifier: row?.verifier ?? '', authState: row?.state ?? '' }
}
