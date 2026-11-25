import { join, dirname } from 'node:path'
import { mkdirSync, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { Database } from 'bun:sqlite'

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
      CREATE TABLE IF NOT EXISTS playlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS playlist_tracks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        playlist_id TEXT NOT NULL,
        uri TEXT NOT NULL,
        name TEXT,
        artists TEXT,
        album TEXT,
        duration_ms INTEGER,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_playlist_tracks_playlist_id ON playlist_tracks(playlist_id);
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL,
        amount REAL NOT NULL,
        track_id TEXT NOT NULL,
        track_name TEXT NOT NULL,
        track_artist TEXT NOT NULL DEFAULT '',
        requester_name TEXT NOT NULL,
        requester_message TEXT NOT NULL DEFAULT '',
        payment_method TEXT NOT NULL,
        qr_code TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        hold_reason TEXT,
        previous_status TEXT,
        external_transaction_id TEXT,
        created_at TEXT NOT NULL,
        paid_at TEXT,
        held_at TEXT,
        completed_at TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
      CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at DESC);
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

export function syncPlaybackState(
  trackId: string,
  trackName: string | null,
  artists: string | null,
  deviceId: string,
) {
  const now = new Date().toISOString()
  getDb()
    .query(
      `INSERT INTO playback_state (device_id, track_id, track_name, artists, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET
         track_id = excluded.track_id,
         track_name = excluded.track_name,
         artists = excluded.artists,
         updated_at = excluded.updated_at
       WHERE playback_state.track_id != excluded.track_id`,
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

export type PlaylistRow = {
  id: string
  name: string
  created_at: string
  updated_at: string
}

export type PlaylistTrackRow = {
  uri: string
  name: string
  artists: string
  album: string
  duration_ms: number
}

export function getPlaylists(): PlaylistRow[] {
  return getDb()
    .query('SELECT id, name, created_at, updated_at FROM playlists ORDER BY updated_at DESC')
    .all() as PlaylistRow[]
}

export function getPlaylist(id: string) {
  const playlist = getDb().query('SELECT * FROM playlists WHERE id = ?').get(id) as { id: string; name: string; created_at: string; updated_at: string } | null
  if (!playlist) return null
  const tracks = getDb().query('SELECT * FROM playlist_tracks WHERE playlist_id = ? ORDER BY position, id').all(id) as PlaylistTrackRow[]
  return { ...playlist, tracks }
}

export function createPlaylist(name: string) {
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '_' + Date.now().toString(36)
  const now = new Date().toISOString()
  getDb().query('INSERT INTO playlists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, name.trim(), now, now)
  return { id, name: name.trim(), tracks: [], created_at: now, updated_at: now }
}

export function updatePlaylistName(id: string, name: string) {
  const now = new Date().toISOString()
  getDb().query('UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), now, id)
  return { ...getPlaylist(id), name: name.trim(), updated_at: now }
}

export function deletePlaylist(id: string) {
  getDb().query('DELETE FROM playlists WHERE id = ?').run(id)
}

export function addTrackToPlaylist(id: string, track: { uri: string; name: string; artists: string; album: string; duration_ms: number }) {
  const now = new Date().toISOString()
  const pos = (getDb().query('SELECT COALESCE(MAX(position), -1) + 1 as pos FROM playlist_tracks WHERE playlist_id = ?').get(id) as { pos: number })?.pos || 0
  getDb().query(
    `INSERT INTO playlist_tracks (playlist_id, uri, name, artists, album, duration_ms, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, track.uri, track.name, track.artists, track.album, track.duration_ms, pos, now)
  getDb().query('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id)
}

export function removeTrackFromPlaylist(id: string, uri: string) {
  getDb().query('DELETE FROM playlist_tracks WHERE playlist_id = ? AND uri = ?').run(id, uri)
  const now = new Date().toISOString()
  getDb().query('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id)
}

export function reorderPlaylistTracks(id: string, fromIndex: number, toIndex: number) {
  const tracks = getDb().query('SELECT id, uri FROM playlist_tracks WHERE playlist_id = ? ORDER BY position, id').all(id) as Array<{ id: number; uri: string }>
  if (fromIndex < 0 || fromIndex >= tracks.length || toIndex < 0 || toIndex >= tracks.length) return null
  const track = tracks.splice(fromIndex, 1)[0]
  tracks.splice(toIndex, 0, track)
  tracks.forEach((t, i) => {
    getDb().query('UPDATE playlist_tracks SET position = ? WHERE id = ?').run(i, t.id)
  })
  const now = new Date().toISOString()
  getDb().query('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, id)
  return getPlaylist(id)
}

export const TRANSACTION_STATUSES = ['pending', 'paid', 'held', 'completed', 'cancelled', 'refunded'] as const
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number]

export function isTransactionStatus(value: string): value is TransactionStatus {
  return (TRANSACTION_STATUSES as readonly string[]).includes(value)
}

export type TransactionRow = {
  id: string
  reference: string
  amount: number
  track_id: string
  track_name: string
  track_artist: string
  requester_name: string
  requester_message: string
  payment_method: string
  qr_code: string | null
  status: TransactionStatus
  hold_reason: string | null
  previous_status: TransactionStatus | null
  external_transaction_id: string | null
  created_at: string
  paid_at: string | null
  held_at: string | null
  completed_at: string | null
  updated_at: string
}

export type CreateTransactionInput = {
  id: string
  reference: string
  amount: number
  track_id: string
  track_name: string
  track_artist?: string
  requester_name: string
  requester_message?: string
  payment_method: string
  qr_code?: string | null
}

export type TransactionSummary = {
  total_count: number
  total_revenue: number
  held_amount: number
  pending_amount: number
  counts: Record<TransactionStatus, number>
}

export type TransactionActionResult =
  | { ok: true; transaction: TransactionRow }
  | { ok: false; status: 400 | 404; error: string }

export function createTransaction(input: CreateTransactionInput): TransactionRow {
  const now = new Date().toISOString()
  getDb()
    .query(
      `INSERT INTO transactions (
        id, reference, amount, track_id, track_name, track_artist,
        requester_name, requester_message, payment_method, qr_code,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .run(
      input.id,
      input.reference,
      input.amount,
      input.track_id,
      input.track_name,
      input.track_artist ?? '',
      input.requester_name,
      input.requester_message ?? '',
      input.payment_method,
      input.qr_code ?? null,
      now,
      now,
    )
  return getTransaction(input.id)!
}

export function getTransaction(id: string): TransactionRow | null {
  return (getDb().query('SELECT * FROM transactions WHERE id = ?').get(id) as TransactionRow | null) ?? null
}

export function getTransactions(opts?: { status?: TransactionStatus; limit?: number }): TransactionRow[] {
  const rawLimit = opts?.limit
  const limit =
    typeof rawLimit === 'number' && Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500)
      : 100
  if (opts?.status) {
    return getDb()
      .query('SELECT * FROM transactions WHERE status = ? ORDER BY created_at DESC, rowid DESC LIMIT ?')
      .all(opts.status, limit) as TransactionRow[]
  }
  return getDb()
    .query('SELECT * FROM transactions ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(limit) as TransactionRow[]
}

export function getTransactionSummary(): TransactionSummary {
  const counts: Record<TransactionStatus, number> = {
    pending: 0,
    paid: 0,
    held: 0,
    completed: 0,
    cancelled: 0,
    refunded: 0,
  }
  const db = getDb()
  const grouped = db
    .query('SELECT status, COUNT(*) AS count FROM transactions GROUP BY status')
    .all() as Array<{ status: string; count: number }>
  let totalCount = 0
  for (const row of grouped) {
    if (isTransactionStatus(row.status)) {
      counts[row.status] = row.count
    }
    totalCount += row.count
  }
  const totals = db
    .query(
      `SELECT
        COALESCE(SUM(CASE WHEN status IN ('paid', 'completed') THEN amount ELSE 0 END), 0) AS total_revenue,
        COALESCE(SUM(CASE WHEN status = 'held' THEN amount ELSE 0 END), 0) AS held_amount,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) AS pending_amount
      FROM transactions`,
    )
    .get() as { total_revenue: number; held_amount: number; pending_amount: number } | null
  return {
    total_count: totalCount,
    total_revenue: totals?.total_revenue ?? 0,
    held_amount: totals?.held_amount ?? 0,
    pending_amount: totals?.pending_amount ?? 0,
    counts,
  }
}

export function findTransactionByReferenceOrTrack(reference: string): TransactionRow | null {
  if (!reference) return null
  const db = getDb()
  const exact = db
    .query('SELECT * FROM transactions WHERE reference = ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .get(reference) as TransactionRow | null
  if (exact) return exact
  const candidates = db
    .query("SELECT * FROM transactions WHERE status IN ('pending', 'held') ORDER BY created_at DESC, rowid DESC")
    .all() as TransactionRow[]
  return candidates.find((row) => Boolean(row.track_id) && reference.includes(row.track_id)) ?? null
}

export function holdTransaction(id: string, reason?: string): TransactionActionResult {
  const tx = getTransaction(id)
  if (!tx) return { ok: false, status: 404, error: 'Transaction not found' }
  if (tx.status === 'held') return { ok: false, status: 400, error: 'Transaction is already on hold' }
  if (tx.status !== 'pending' && tx.status !== 'paid') {
    return { ok: false, status: 400, error: 'Cannot hold a completed, cancelled, or refunded transaction' }
  }
  const now = new Date().toISOString()
  getDb()
    .query(
      `UPDATE transactions
       SET previous_status = ?, status = 'held', hold_reason = ?, held_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(tx.status, reason?.trim() || null, now, now, id)
  return { ok: true, transaction: getTransaction(id)! }
}

export function releaseTransaction(id: string): TransactionActionResult {
  const tx = getTransaction(id)
  if (!tx) return { ok: false, status: 404, error: 'Transaction not found' }
  if (tx.status !== 'held') return { ok: false, status: 400, error: 'Only held transactions can be released' }
  const nextStatus: TransactionStatus = tx.previous_status === 'paid' || tx.paid_at ? 'paid' : 'pending'
  const now = new Date().toISOString()
  getDb()
    .query(
      `UPDATE transactions
       SET status = ?, hold_reason = NULL, previous_status = NULL, held_at = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .run(nextStatus, now, id)
  return { ok: true, transaction: getTransaction(id)! }
}

export function approveTransaction(id: string, externalTransactionId?: string): TransactionActionResult {
  const tx = getTransaction(id)
  if (!tx) return { ok: false, status: 404, error: 'Transaction not found' }
  if (tx.status === 'paid') return { ok: false, status: 400, error: 'Transaction is already paid' }
  if (tx.status !== 'pending' && tx.status !== 'held') {
    return { ok: false, status: 400, error: 'Cannot approve a finalized transaction' }
  }
  const now = new Date().toISOString()
  getDb()
    .query(
      `UPDATE transactions
       SET status = 'paid', paid_at = ?, hold_reason = NULL, previous_status = NULL, held_at = NULL,
           external_transaction_id = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(tx.paid_at ?? now, externalTransactionId ?? tx.external_transaction_id, now, id)
  return { ok: true, transaction: getTransaction(id)! }
}

export function recordWebhookPayment(id: string, externalTransactionId?: string): TransactionActionResult {
  const tx = getTransaction(id)
  if (!tx) return { ok: false, status: 404, error: 'Transaction not found' }
  if (tx.status === 'pending') return approveTransaction(id, externalTransactionId)
  if (tx.status === 'held') {
    const now = new Date().toISOString()
    getDb()
      .query(
        `UPDATE transactions
         SET previous_status = 'paid', paid_at = ?, external_transaction_id = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(tx.paid_at ?? now, externalTransactionId ?? tx.external_transaction_id, now, id)
    return { ok: true, transaction: getTransaction(id)! }
  }
  if (tx.status === 'paid' || tx.status === 'completed') {
    return { ok: true, transaction: tx }
  }
  return { ok: false, status: 400, error: 'Cannot record payment for a cancelled or refunded transaction' }
}

export function completeTransaction(id: string): TransactionActionResult {
  const tx = getTransaction(id)
  if (!tx) return { ok: false, status: 404, error: 'Transaction not found' }
  if (tx.status === 'held') {
    return { ok: false, status: 400, error: 'Transaction is on hold; release or approve it first' }
  }
  if (tx.status === 'pending') return { ok: false, status: 400, error: 'Transaction must be paid before completing' }
  if (tx.status === 'completed') return { ok: false, status: 400, error: 'Transaction is already completed' }
  if (tx.status !== 'paid') {
    return { ok: false, status: 400, error: 'Cannot complete a cancelled or refunded transaction' }
  }
  const now = new Date().toISOString()
  getDb()
    .query(
      `UPDATE transactions
       SET status = 'completed', completed_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(now, now, id)
  return { ok: true, transaction: getTransaction(id)! }
}

export function cancelTransaction(id: string, opts?: { reason?: string; refund?: boolean }): TransactionActionResult {
  const tx = getTransaction(id)
  if (!tx) return { ok: false, status: 404, error: 'Transaction not found' }
  if (tx.status === 'cancelled' || tx.status === 'refunded') {
    return { ok: false, status: 400, error: 'Transaction is already cancelled or refunded' }
  }
  if (tx.status === 'completed' && !opts?.refund) {
    return { ok: false, status: 400, error: 'Completed transactions can only be refunded' }
  }
  const targetStatus: TransactionStatus = opts?.refund || tx.paid_at ? 'refunded' : 'cancelled'
  const now = new Date().toISOString()
  getDb()
    .query(
      `UPDATE transactions
       SET status = ?, previous_status = NULL, hold_reason = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(targetStatus, opts?.reason?.trim() || tx.hold_reason, now, id)
  return { ok: true, transaction: getTransaction(id)! }
}
