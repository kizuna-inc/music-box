import { describe, expect, it } from 'bun:test'
import app from '../index'

describe('Dashboard', () => {
  it('serves dashboard HTML at / and /dashboard', async () => {
    const resHome = await app.request('/')
    expect(resHome.status).toBe(200)
    expect(resHome.headers.get('content-type')).toContain('text/html')

    const resDash = await app.request('/dashboard')
    expect(resDash.status).toBe(200)
    expect(resDash.headers.get('content-type')).toContain('text/html')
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
    delete process.env.SPOTIFY_CLIENT_ID
    delete process.env.SPOTIFY_CLIENT_SECRET
    const res = await app.request('/spotify/search?q=test')
    expect(res.status).toBe(500)
    const json = await res.json()
    expect(json).toEqual({ error: 'Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET' })
  })
})
