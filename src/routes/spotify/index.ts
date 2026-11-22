import { Hono } from 'hono'
import auth from './auth'
import credentials from './credentials'
import me from './me'
import devices from './devices'
import search from './search'
import tracks from './tracks'
import play from './play'
import player from './player'
import queue from './queue'
import webPlayback from './web-playback'
import payment from '../payment'
import requestSong from '../request-song'

const spotify = new Hono()

spotify.route('/auth', auth)
spotify.route('/credentials', credentials)
spotify.route('/me/player/devices', devices)
spotify.route('/me', me)
spotify.route('/search', search)
spotify.route('/tracks', tracks)
spotify.route('/play', play)
spotify.route('/player', player)
spotify.route('/queue', queue)
spotify.route('/web-playback', webPlayback)

// Payment & song request routes (mounted under /api)
const api = new Hono()
api.route('/payment', payment)
api.route('/request-song', requestSong)
spotify.route('/api', api)

export default spotify
