import { Hono } from 'hono'
import { renderDashboard } from './dashboard'
import { routeController } from './routes'

const app = new Hono()

app.get('/', (c) => c.html(renderDashboard()))
app.route('/', routeController)

export default app
