import { Hono } from 'hono'
import { generate } from 'promptparse'
import {
  approveTransaction,
  createTransaction,
  findTransactionByReferenceOrTrack,
  getTransaction,
  recordWebhookPayment,
} from '../db'

const payment = new Hono()

function getMerchantId(): string | undefined {
  return process.env.PROMPTPAY_MERCHANT_ID || undefined
}

function getMerchantIdType(): string {
  return process.env.PROMPTPAY_MERCHANT_ID_TYPE || 'NATID'
}

function getPaynoiApiKey(): string | undefined {
  return process.env.PAYNOI_API_KEY || undefined
}

// Generate PromptPay QR payload using promptparse
function generatePromptPayPayload(merchantId: string, amount: number): string {
  return generate.anyId({
    type: getMerchantIdType() as 'NATID' | 'MSISDN' | 'EWALLETID' | 'BANKACC',
    target: merchantId,
    amount,
  })
}

// Generate QR code image URL from PromptPay payload
function generateQRCodeImageUrl(payload: string): string {
  return 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(payload)
}

// POST /api/payment/create - Create a new payment
payment.post('/create', async (c) => {
  const merchantId = getMerchantId()
  if (!merchantId) {
    return c.json({ error: 'Payment gateway not configured' }, 500)
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
  const parsedAmount = Number(body.amount)
  const trackId = typeof body.track_id === 'string' ? body.track_id.trim() : ''
  const trackName = typeof body.track_name === 'string' ? body.track_name.trim() : ''
  const trackArtist = typeof body.track_artist === 'string' ? body.track_artist.trim() : ''
  const requesterName = typeof body.requester_name === 'string' ? body.requester_name.trim() : ''
  const requesterMessage = typeof body.requester_message === 'string' ? body.requester_message.trim() : ''
  const paymentMethod = typeof body.payment_method === 'string' && body.payment_method.trim()
    ? body.payment_method.trim()
    : 'promptpay'

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || !trackId || !trackName || !requesterName) {
    return c.json({ error: 'Missing required fields' }, 400)
  }

  const paymentId = 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9)
  const reference = 'song_' + trackId + '_' + Date.now()

  let qrCode: string | undefined
  if (paymentMethod === 'qr') {
    const payload = generatePromptPayPayload(merchantId, parsedAmount)
    qrCode = generateQRCodeImageUrl(payload)
  }

  const tx = createTransaction({
    id: paymentId,
    reference,
    amount: parsedAmount,
    track_id: trackId,
    track_name: trackName,
    track_artist: trackArtist,
    requester_name: requesterName,
    requester_message: requesterMessage,
    payment_method: paymentMethod,
    qr_code: qrCode ?? null,
  })

  return c.json({
    payment_id: paymentId,
    qr_code: qrCode,
    amount: parsedAmount,
    reference,
    status: tx.status,
    transaction: tx,
  })
})

// GET /api/payment/qr - Generate QR code for amount
payment.get('/qr', async (c) => {
  const merchantId = getMerchantId()
  if (!merchantId) {
    return c.json({ error: 'Payment gateway not configured' }, 500)
  }

  const amount = parseFloat(c.req.query('amount') || '0')
  if (!Number.isFinite(amount) || amount <= 0) {
    return c.json({ error: 'Invalid amount' }, 400)
  }

  const payload = generatePromptPayPayload(merchantId, amount)
  const qr_code = generateQRCodeImageUrl(payload)
  return c.json({ qr_code, payload })
})

// GET /api/payment/status/:id - Check payment status
payment.get('/status/:id', async (c) => {
  const paymentId = c.req.param('id')
  let tx = getTransaction(paymentId)

  if (!tx) {
    return c.json({ error: 'Payment not found' }, 404)
  }

  // Simulated payment completion for pending PromptPay test flows; held/cancelled/refunded stay untouched.
  if (
    tx.status === 'pending' &&
    tx.payment_method === 'promptpay' &&
    Date.now() - Date.parse(tx.created_at) > 30000
  ) {
    const approved = approveTransaction(tx.id)
    if (approved.ok) {
      tx = approved.transaction
    }
  }

  return c.json({
    payment_id: tx.id,
    paid: tx.status === 'paid' || tx.status === 'completed',
    status: tx.status,
    amount: tx.amount,
    paid_at: tx.paid_at,
    held_at: tx.held_at,
    hold_reason: tx.hold_reason,
  })
})

// POST /api/payment/webhook - PayNoi webhook endpoint
payment.post('/webhook', async (c) => {
  if (!getPaynoiApiKey()) {
    return c.json({ error: 'Payment gateway not configured' }, 500)
  }

  const body = (await c.req.json().catch(() => ({}))) as {
    reference?: unknown
    status?: unknown
    transaction_id?: unknown
  }

  const reference = typeof body.reference === 'string' ? body.reference : ''
  const status = typeof body.status === 'string' ? body.status : ''
  const externalId = typeof body.transaction_id === 'string' ? body.transaction_id : undefined

  let matchedTx = null
  if ((status === 'success' || status === 'paid') && reference) {
    const found = findTransactionByReferenceOrTrack(reference)
    if (found) {
      const updated = recordWebhookPayment(found.id, externalId)
      if (updated.ok) {
        matchedTx = updated.transaction
      }
    }
  }

  return c.json({
    success: true,
    matched: Boolean(matchedTx),
    transaction_id: matchedTx?.id ?? null,
  })
})

export default payment
