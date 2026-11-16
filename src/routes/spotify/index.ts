import { Hono } from 'hono'
import auth from './auth'
import credentials from './credentials'
import me from './me'
import devices from './devices'
import search from './search'
import tracks from './tracks'
import play from './play'

const spotify = new Hono()

spotify.route('/auth', auth)
spotify.route('/credentials', credentials)
spotify.route('/me/player/devices', devices)
spotify.route('/me', me)
spotify.route('/search', search)
spotify.route('/tracks', tracks)
spotify.route('/play', play)

export default spotify
