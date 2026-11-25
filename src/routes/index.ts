import { Hono } from 'hono'
import spotify from './spotify'
import payment from './payment'
import transactions from './transactions'
import requestSong from './request-song'

const routeController = new Hono()

routeController.route('/spotify', spotify)

const api = new Hono()
api.route('/payment', payment)
api.route('/transactions', transactions)
api.route('/request-song', requestSong)
routeController.route('/api', api)

export { routeController }
