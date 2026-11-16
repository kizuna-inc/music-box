# Music Box

Stationery-grade Spotify catalog search & track index ledger (Hono + Bun).

## Run (development)

```sh
bun install
bun run dev        # http://localhost:3000
```

Spotify app credentials: set `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` in a
local `.env` (see `.env.example`), **or** open the dashboard and use the
"Spotify credentials" bar to save them to the backend (env vars take
precedence when both are set).

## Run (compiled binary)

```sh
bun run build      # ./dist/music-box-linux-x64, ./dist/music-box-linux-arm64
```

The binary is self-contained: no `.env` required. On first run the dashboard
shows a credentials bar — save your Client ID / Secret there and they persist
in `~/.music-box/spotify-credentials.json` (override the path with
`SPOTIFY_CREDENTIAL_STORE`).

## API

Full endpoint reference: [docs/API.md](docs/API.md).

Highlights:

- `GET /spotify/search?q=&type=` — search tracks, artists, albums
- `GET /spotify/tracks/:id` — single track by ID
- `GET /spotify/me`, `GET /spotify/me/player/devices` — user session + devices
- `POST /spotify/play/:trackId?device_id=` — play on a specific device (or the
  active device) and log the play
- `GET /spotify/play/ledger` — SQLite-backed now-playing + play history
- `GET|POST /spotify/credentials` — inspect / store backend credentials
- `GET /spotify/auth/url`, `GET /spotify/auth/callback` — PKCE connect flow

## Test

```sh
bun test
bunx tsc --noEmit
```
