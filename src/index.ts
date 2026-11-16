import { Hono } from 'hono'
import { routeController } from './routes'
// Static dashboard files, inlined into the binary as text at compile time.
import dashboardHtml from '../public/dashboard.html' with { type: 'text' }
import dashboardCss from '../public/dashboard.css' with { type: 'text' }
import dashboardJs from '../public/dashboard.js' with { type: 'text' }

const app = new Hono()

app.get('/', (c) => c.html(String(dashboardHtml)))
app.get('/dashboard', (c) => c.html(String(dashboardHtml)))
app.get('/dashboard.css', (c) => c.body(dashboardCss, 200, { 'Content-Type': 'text/css' }))
app.get('/dashboard.js', (c) => c.body(dashboardJs, 200, { 'Content-Type': 'text/javascript' }))

app.route('/', routeController)

export default app
