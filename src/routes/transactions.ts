import { Hono, type Context } from 'hono'
import {
  approveTransaction,
  cancelTransaction,
  completeTransaction,
  getTransaction,
  getTransactions,
  getTransactionSummary,
  holdTransaction,
  isTransactionStatus,
  releaseTransaction,
  type TransactionActionResult,
} from '../db'
import { startTrackPlayback } from './spotify/play'

const transactions = new Hono()

function respondAction(c: Context, result: TransactionActionResult) {
  if (!result.ok) {
    return c.json({ error: result.error }, result.status)
  }
  return c.json({
    transaction: result.transaction,
    summary: getTransactionSummary(),
  })
}

// GET /api/transactions?status=&limit= - List transactions with summary metrics
transactions.get('/', (c) => {
  const statusParam = c.req.query('status')
  if (statusParam && !isTransactionStatus(statusParam)) {
    return c.json({ error: 'Invalid status filter' }, 400)
  }

  const limitParam = c.req.query('limit')
  const parsedLimit = limitParam ? parseInt(limitParam, 10) : NaN
  const limit = Number.isFinite(parsedLimit) ? parsedLimit : undefined

  return c.json({
    transactions: getTransactions({
      status: statusParam && isTransactionStatus(statusParam) ? statusParam : undefined,
      limit,
    }),
    summary: getTransactionSummary(),
  })
})

// GET /api/transactions/:id - Fetch a single transaction
transactions.get('/:id', (c) => {
  const tx = getTransaction(c.req.param('id'))
  if (!tx) {
    return c.json({ error: 'Transaction not found' }, 404)
  }
  return c.json({ transaction: tx })
})

// POST /api/transactions/:id/hold - Place a pending or paid transaction on hold
transactions.post('/:id/hold', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown }
  const reason = typeof body.reason === 'string' ? body.reason : undefined
  return respondAction(c, holdTransaction(c.req.param('id'), reason))
})

// POST /api/transactions/:id/release - Release a held transaction back to its prior state
transactions.post('/:id/release', (c) => {
  return respondAction(c, releaseTransaction(c.req.param('id')))
})

// POST /api/transactions/:id/approve - Manually approve/mark a transaction paid
transactions.post('/:id/approve', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { external_transaction_id?: unknown }
  const externalId = typeof body.external_transaction_id === 'string' ? body.external_transaction_id : undefined
  return respondAction(c, approveTransaction(c.req.param('id'), externalId))
})

// POST /api/transactions/:id/complete - Mark a paid transaction completed
transactions.post('/:id/complete', (c) => {
  return respondAction(c, completeTransaction(c.req.param('id')))
})

// POST /api/transactions/:id/cancel - Cancel an unpaid transaction or refund a paid/completed one
transactions.post('/:id/cancel', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { reason?: unknown; refund?: unknown }
  const reason = typeof body.reason === 'string' ? body.reason : undefined
  return respondAction(
    c,
    cancelTransaction(c.req.param('id'), {
      reason,
      refund: Boolean(body.refund),
    }),
  )
})

// POST /api/transactions/:id/play - Start Spotify playback for a paid transaction and complete it
transactions.post('/:id/play', async (c) => {
  const id = c.req.param('id')
  const tx = getTransaction(id)
  if (!tx) {
    return c.json({ error: 'Transaction not found' }, 404)
  }

  if (tx.status !== 'paid') {
    const errorByStatus: Record<string, string> = {
      held: 'Transaction is on hold; release or approve it before playing',
      pending: 'Transaction must be paid before playing',
      completed: 'Transaction has already been played',
    }
    return c.json(
      { error: errorByStatus[tx.status] ?? 'Cannot play a cancelled or refunded transaction' },
      400,
    )
  }

  const body = (await c.req.json().catch(() => ({}))) as { device_id?: unknown; device_name?: unknown }
  const deviceId = typeof body.device_id === 'string' ? body.device_id : undefined
  const deviceName = typeof body.device_name === 'string' ? body.device_name : null

  const playback = await startTrackPlayback(tx.track_id, { deviceId, deviceName })
  if (!playback.ok) {
    return c.json({ error: playback.error }, playback.status)
  }

  const completed = completeTransaction(tx.id)
  return c.json({
    ok: true,
    transaction: completed.ok ? completed.transaction : tx,
    playback,
    summary: getTransactionSummary(),
  })
})

export default transactions
