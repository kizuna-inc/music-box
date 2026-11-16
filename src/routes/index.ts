import { Hono } from 'hono'
import spotify from './spotify'

const routeController = new Hono()

routeController.route('/spotify', spotify)

export { routeController }
