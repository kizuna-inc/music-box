# Music Box API Reference

Hono + Bun proxy and control API for the Spotify Web API, plus a SQLite play
ledger. All `/spotify/*` routes are JSON unless noted. Base URL: `http://localhost:3000`
by default (override with `PORT`).

## Configuration

| Env var | Purpose | Default |
|---|---|---|
| `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` | App credentials (client-credentials + PKCE exchange). Takes precedence over the stored file. | — |
| `SPOTIFY_CREDENTIAL_STORE` | Path of the JSON credential store written by `POST /spotify/credentials`. | `~/.music-box/spotify-credentials.json` |
| `MUSIC_BOX_DB` | Path of the SQLite database (persists Spotify OAuth session tokens, PKCE state, and play ledger). | `~/.music-box/music-box.sqlite` |
| `PORT` | HTTP port. | `3000` |

Credential precedence: environment first, then the stored file. The secret is
never returned by any endpoint.

## Errors

| Status | Meaning |
|---|---|
| `400` | Missing/invalid request input (e.g. no `q`). |
| `401` | No connected Spotify user session (auth routes need the Connect flow). |
| `404` | Unknown route / Spotify 404 passthrough. |
| `500` | Server credentials missing (env and store), or Spotify token failure. |
| `502` | Unexpected upstream Spotify response shape. |

Error body shape: `{ "error": "message" }`. Spotify passthrough routes keep the
upstream status and body when the body is a JSON object.

## Endpoints

### `GET /` and `GET /dashboard`

Serves the dashboard UI (static `dashboard.html` + `/dashboard.css` +
`/dashboard.js`).

### Credentials

#### `GET /spotify/credentials`

Reports which credential source the backend resolves. Never returns the secret.

```json
{ "source": "env" | "stored" | "none", "hasClientSecret": true }
```

#### `POST /spotify/credentials`

Persists app credentials to the backend store (JSON file). Used by the
dashboard's "Spotify credentials" bar and by the compiled binary (no `.env`).

Request:

```json
{ "client_id": "…", "client_secret": "…" }
```

- `200` `{ "ok": true }`
- `400` `{ "error": "client_id and client_secret are required" }`

### Authentication (PKCE, full-page redirect)

#### `GET /spotify/auth/url`

Starts the PKCE flow. `302`s the browser to Spotify's authorize endpoint with
`redirect_uri` set to `/spotify/auth/callback` (`localhost` rewritten to `127.0.0.1`).
Missing client id → `500` `{ "error": "Missing SPOTIFY_CLIENT_ID" }`.

#### `GET /spotify/auth/callback`

Spotify's redirect target. Exchanges the code, persists the user access + refresh
tokens in SQLite (`MUSIC_BOX_DB`, surviving hot-reloads and restarts), then `302`s back to `/dashboard`. Query params:

- `?connected=1` — token exchanged; dashboard re-reads `/spotify/me`.
- `?connect_error=<msg>` — Spotify error (`access_denied`, `invalid_scope`,
  state mismatch, no code, token-exchange failure).

### Spotify passthrough (user session)

#### `GET /spotify/me`

Profile of the connected user. `401` when not connected.

#### `GET /spotify/me/player/devices`

List of the user's player devices. `401` when not connected.

#### `GET /spotify/search?q=&type=`

Spotify search. `q` required (`400` otherwise); `type` ∈ `track` (default),
`artist`, `album`.

#### `GET /spotify/tracks/:id`

Single track by Spotify track id.

### Playback + ledger

#### `POST /spotify/play/:trackId?device_id=&device_name=`

Starts the track on a player device and logs the play to SQLite.

- `device_id` — target a specific device (`PUT /me/player/play?device_id=…`).
  Omit to play on the active device.
- `device_name` — label stored in the ledger (cosmetic).

On success the play is recorded; with an explicit `device_id` the ledger row
uses that device, otherwise the currently-active device (if any).

```json
{ "ok": true, "track_id": "…", "device_id": "dev-1", "played_at": "2026-11-13T…" }
```

- `200` on success (Spotify returns `204`; this endpoint reports `200` with the
  ledger summary).
- `401` no user session.
- `4xx`/`5xx` Spotify playback error passthrough (e.g. device not found,
  premium-only operation).

#### `GET /spotify/play/ledger`

The SQLite-backed ledger: per-device now-playing (most recent first) and the
play history.

```json
{
  "now_playing": [
    { "track_id": "…", "track_name": "…", "artists": "…", "device_id": "…", "device_name": "…", "created_at": "…" }
  ],
  "history": [
    { "track_id": "…", "track_name": "…", "artists": "…", "device_id": "…", "device_name": "…", "created_at": "…" }
  ]
}
```

`now_playing` reflects the last play per device (`playback_state` table);
`history` is the full `play_log` table, most recent first, capped at 50 rows.
