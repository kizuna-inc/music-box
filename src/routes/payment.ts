import { Hono } from 'hono'
import { generate } from 'promptparse'

const payment = new Hono()

// PromptPay configuration
const PROMPTPAY_MERCHANT_ID = process.env.PROMPTPAY_MERCHANT_ID
const PROMPTPAY_MERCHANT_ID_TYPE = process.env.PROMPTPAY_MERCHANT_ID_TYPE || 'NATID'
const PROMPTPAY_MERCHANT_NAME = process.env.PROMPTPAY_MERCHANT_NAME || 'Music Box'
const PAYNOI_API_KEY = process.env.PAYNOI_API_KEY
const PAYNOI_RECORD_KEY = process.env.PAYNOI_RECORD_KEY

if (!PROMPTPAY_MERCHANT_ID) {
  console.warn('PROMPTPAY_MERCHANT_ID not set - payment endpoints will return 500')
}

// In-memory payment store (use SQLite in production)
const payments = new Map<string, {
  id: string
  amount: number
  track_id: string
  track_name: string
  track_artist: string
  requester_name: string
  requester_message: string
  payment_method: string
  qr_code?: string
  paid: boolean
  created_at: number
  paid_at?: number
}>()

// Generate PromptPay QR payload using promptparse
function generatePromptPayPayload(amount: number, reference: string): string {
  const payload = generate.anyId({
    type: PROMPTPAY_MERCHANT_ID_TYPE as 'NATID' | 'MSISDN' | 'EWALLETID' | 'BANKACC',
    target: PROMPTPAY_MERCHANT_ID!,
    amount: amount
  })
  return payload
}

// Generate QR code image URL from PromptPay payload
function generateQRCodeImageUrl(payload: string): string {
  return 'https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=' + encodeURIComponent(payload)
}

// POST /api/payment/create - Create a new payment
payment.post('/create', async (c) => {
  if (!PROMPTPAY_MERCHANT_ID) {
    return c.json({ error: 'Payment gateway not configured' }, 500)
  }

  const body = await c.req.json()
  const { amount, track_id, track_name, track_artist, requester_name, requester_message, payment_method } = body

  if (!amount || !track_id || !track_name || !requester_name) {
    return c.json({ error: 'Missing required fields' }, 400)
  }

  const paymentId = 'pay_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9)
  const reference = 'song_' + track_id + '_' + Date.now()

  let qr_code: string | undefined
  if (payment_method === 'qr') {
    const payload = generatePromptPayPayload(amount, reference)
    qr_code = generateQRCodeImageUrl(payload)
  }

  const paymentRecord = {
    id: paymentId,
    amount,
    track_id,
    track_name,
    track_artist,
    requester_name,
    requester_message: requester_message || '',
    payment_method,
    qr_code,
    paid: false,
    created_at: Date.now()
  }

  payments.set(paymentId, paymentRecord)

  // Clean up old payments (older than 1 hour)
  const oneHourAgo = Date.now() - 3600000
  for (const [key, p] of payments.entries()) {
    if (p.created_at < oneHourAgo) payments.delete(key)
  }

  return c.json({
    payment_id: paymentId,
    qr_code,
    amount,
    reference
  })
})

// GET /api/payment/qr - Generate QR code for amount
payment.get('/qr', async (c) => {
  if (!PROMPTPAY_MERCHANT_ID) {
    return c.json({ error: 'Payment gateway not configured' }, 500)
  }

  const amount = parseFloat(c.req.query('amount') || '0')
  const reference = c.req.query('reference') || 'ref_' + Date.now()

  if (amount <= 0) {
    return c.json({ error: 'Invalid amount' }, 400)
  }

  const payload = generatePromptPayPayload(amount, reference)
  const qr_code = generateQRCodeImageUrl(payload)
  return c.json({ qr_code, payload })
})

// GET /api/payment/status/:id - Check payment status
payment.get('/status/:id', async (c) => {
  const paymentId = c.req.param('id')
  const payment = payments.get(paymentId)

  if (!payment) {
    return c.json({ error: 'Payment not found' }, 404)
  }

  // In production, verify with PayNoi API using record_key
  // For now, simulate payment completion for testing
  if (!payment.paid && payment.payment_method === 'promptpay') {
    // Simulate payment after 30 seconds for testing
    if (Date.now() - payment.created_at > 30000) {
      payment.paid = true
      payment.paid_at = Date.now()
    }
  }

  // If PayNoi credentials are available, could poll actual API:
  // if (PAYNOI_API_KEY && PAYNOI_RECORD_KEY) {
  //   const res = await fetch('https://paynoi.com/api_line?api_key=' + PAYNOI_API_KEY + '&record_key=' + PAYNOI_RECORD_KEY + '&limit=50')
  //   // ... check for transaction matching payment.reference
  // }

  return c.json({
    payment_id: payment.id,
    paid: payment.paid,
    amount: payment.amount,
    paid_at: payment.paid_at
  })
})

// POST /api/payment/webhook - PayNoi webhook endpoint
payment.post('/webhook', async (c) => {
  if (!PAYNOI_API_KEY) {
    return c.json({ error: 'Payment gateway not configured' }, 500)
  }

  // Verify webhook signature if PayNoi provides one
  // const signature = c.req.header('x-paynoi-signature')
  // if (!verifySignature(signature, await c.req.text())) {
  //   return c.json({ error: 'Invalid signature' }, 401)
  // }

  const body = await c.req.json()

  // Handle PayNoi webhook payload
  // Adapt to actual PayNoi webhook format
  const { reference, status, transaction_id } = body

  if (status === 'success' || status === 'paid') {
    for (const [key, p] of payments.entries()) {
      if (p.track_id && reference?.includes(p.track_id)) {
        p.paid = true
        p.paid_at = Date.now()
        break
      }
    }
  }

  return c.json({ success: true })
})

export default payment