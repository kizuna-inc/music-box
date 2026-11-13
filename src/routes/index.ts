import { Hono } from 'hono'
import { renderDashboard } from '../dashboard'
import spotify from './spotify'

const routeController = new Hono()

routeController.get('/dashboard', (c) => c.html(renderDashboard()))
routeController.route('/spotify', spotify)

export { routeController }
