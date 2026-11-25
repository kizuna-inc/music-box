import { Hono } from 'hono'
import { routeController } from './routes'
import { networkInterfaces } from 'node:os'
// Static dashboard files, inlined into the binary as text at compile time.
import dashboardHtml from '../public/dashboard.html' with { type: 'text' }
import dashboardCss from '../public/dashboard.css' with { type: 'text' }
import dashboardJs from '../public/dashboard.js' with { type: 'text' }
import requestSongHtml from '../public/request-song.html' with { type: 'text' }

const app = new Hono()

// JSON body parser middleware
app.use('*', async (c, next) => {
  const contentType = c.req.header('content-type')
  if (contentType?.startsWith('application/json')) {
    try {
      const text = await c.req.text()
      if (text) {
        let parsed: unknown
        try {
          parsed = JSON.parse(text)
        } catch {
          return c.json({ error: 'Invalid JSON in request body' }, 400)
        }
        // Override json() method to return parsed object
        Object.defineProperty(c.req, 'json', {
          value: () => Promise.resolve(parsed),
          writable: true,
          configurable: true
        })
      }
    } catch {
      return c.json({ error: 'Failed to parse request body' }, 400)
    }
  }
  await next()
})

app.get('/', (c) => c.html(String(dashboardHtml)))
app.get('/dashboard', (c) => c.html(String(dashboardHtml)))
app.get('/request-song', (c) => c.html(String(requestSongHtml)))
app.get('/dashboard.css', (c) => c.body(dashboardCss, 200, { 'Content-Type': 'text/css' }))
app.get('/dashboard.js', (c) => c.body(dashboardJs, 200, { 'Content-Type': 'text/javascript' }))

app.route('/', routeController)

// Log LAN IPs on module load (server startup)
if (import.meta.main) {
  const port = 3000
  const ips = Object.values(networkInterfaces())
    .flatMap((iface) => iface || [])
    .filter((addr) => addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('127.') && !addr.address.endsWith('.0') && !addr.address.endsWith('.255'))
    .map((addr) => addr.address)
  console.log(`Music Box server running on port ${port}`)
  for (const ip of ips) {
    console.log(`  http://${ip}:${port}`)
  }
  console.log(`  http://localhost:${port}`)
}

export default app