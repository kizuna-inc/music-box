import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { unlinkSync } from 'node:fs'
import app from '../index'
import { getDb } from '../db'
import { storeUserToken } from './spotify/client'

function cleanupDbFiles(dbPath: string) {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      unlinkSync(dbPath + suffix)
    } catch {
      /* ignore missing */
    }
  }
}

describe('Transactions & Dashboard integration', () => {
  const originalDb = process.env.MUSIC_BOX_DB
  const originalMerchantId = process.env.PROMPTPAY_MERCHANT_ID
  const originalMerchantType = process.env.PROMPTPAY_MERCHANT_ID_TYPE
  const originalPaynoiKey = process.env.PAYNOI_API_KEY
  const originalFetch = globalThis.fetch

  let tempDbPath = ''

  beforeEach(() => {
    tempDbPath = `/tmp/music-box-tx-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.sqlite`
    process.env.MUSIC_BOX_DB = tempDbPath
    process.env.PROMPTPAY_MERCHANT_ID = '1234567890123'
    process.env.PROMPTPAY_MERCHANT_ID_TYPE = 'NATID'
    process.env.PAYNOI_API_KEY = 'test-paynoi-key'
    getDb()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    process.env.MUSIC_BOX_DB = originalDb ?? ':memory:'
    getDb()
    cleanupDbFiles(tempDbPath)

    if (originalMerchantId === undefined) delete process.env.PROMPTPAY_MERCHANT_ID
    else process.env.PROMPTPAY_MERCHANT_ID = originalMerchantId

    if (originalMerchantType === undefined) delete process.env.PROMPTPAY_MERCHANT_ID_TYPE
    else process.env.PROMPTPAY_MERCHANT_ID_TYPE = originalMerchantType

    if (originalPaynoiKey === undefined) delete process.env.PAYNOI_API_KEY
    else process.env.PAYNOI_API_KEY = originalPaynoiKey
  })

  it('serves the Transactions tab in dashboard HTML and JS', async () => {
    const dashRes = await app.request('/dashboard')
    expect(dashRes.status).toBe(200)
    const html = await dashRes.text()
    expect(html).toContain('data-tab="transactions"')
    expect(html).toContain('id="tab-transactions"')
    expect(html).toContain('id="transactions-list"')
    expect(html).toContain('id="tx-summary"')

    const jsRes = await app.request('/dashboard.js')
    expect(jsRes.status).toBe(200)
    const js = await jsRes.text()
    expect(js).toContain('loadTransactions')
    expect(js).toContain('handleTransactionAction')
  })

  it('mounts /api/* routes directly and rejects invalid status filters or missing IDs', async () => {
    const qrRes = await app.request('/api/payment/qr?amount=20')
    expect(qrRes.status).toBe(200)
    const qrBody = await qrRes.json()
    expect(qrBody.qr_code).toContain('https://api.qrserver.com')
    expect(typeof qrBody.payload).toBe('string')

    const listRes = await app.request('/api/transactions')
    expect(listRes.status).toBe(200)
    const listBody = await listRes.json()
    expect(listBody.transactions).toEqual([])
    expect(listBody.summary.total_count).toBe(0)

    const badFilter = await app.request('/api/transactions?status=bogus')
    expect(badFilter.status).toBe(400)

    const missingTx = await app.request('/api/transactions/nonexistent')
    expect(missingTx.status).toBe(404)

    const missingHold = await app.request('/api/transactions/nonexistent/hold', { method: 'POST' })
    expect(missingHold.status).toBe(404)

    const queueEmpty = await app.request('/api/request-song/queue')
    expect(queueEmpty.status).toBe(200)
    expect(await queueEmpty.json()).toEqual({ queue: [] })
  })

  it('persists payments in SQLite, supports holding/releasing pending payments, and blocks song request while held', async () => {
    const createRes = await app.request('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 25,
        track_id: 'track-hold-1',
        track_name: 'Hold Me Tight',
        track_artist: 'Test Band',
        requester_name: 'Alice',
        requester_message: 'Play next please',
        payment_method: 'promptpay',
      }),
    })
    expect(createRes.status).toBe(200)
    const created = await createRes.json()
    expect(created.status).toBe('pending')
    const txId = created.payment_id as string

    const listRes = await app.request('/api/transactions')
    const listData = await listRes.json()
    expect(listData.transactions).toHaveLength(1)
    expect(listData.summary.pending_amount).toBe(25)
    expect(listData.summary.counts.pending).toBe(1)

    // Hold the pending transaction
    const holdRes = await app.request(`/api/transactions/${txId}/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Verify bank slip' }),
    })
    expect(holdRes.status).toBe(200)
    const heldData = await holdRes.json()
    expect(heldData.transaction.status).toBe('held')
    expect(heldData.transaction.previous_status).toBe('pending')
    expect(heldData.transaction.hold_reason).toBe('Verify bank slip')
    expect(heldData.transaction.held_at).toBeTruthy()
    expect(heldData.summary.held_amount).toBe(25)
    expect(heldData.summary.pending_amount).toBe(0)

    // Holding an already held transaction returns 400
    const doubleHold = await app.request(`/api/transactions/${txId}/hold`, { method: 'POST' })
    expect(doubleHold.status).toBe(400)

    // Backdate created_at > 30s; held status must prevent simulated auto-pay
    getDb()
      .query('UPDATE transactions SET created_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60000).toISOString(), txId)

    const heldStatus = await app.request(`/api/payment/status/${txId}`)
    expect(heldStatus.status).toBe(200)
    expect(await heldStatus.json()).toMatchObject({
      payment_id: txId,
      paid: false,
      status: 'held',
      hold_reason: 'Verify bank slip',
    })

    // Song request while held returns 409
    const blockedReq = await app.request('/api/request-song', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        track_id: 'track-hold-1',
        track_name: 'Hold Me Tight',
        track_artist: 'Test Band',
        requester_name: 'Alice',
        payment_id: txId,
      }),
    })
    expect(blockedReq.status).toBe(409)

    // Release restores to pending (and clears hold fields)
    const releaseRes = await app.request(`/api/transactions/${txId}/release`, { method: 'POST' })
    expect(releaseRes.status).toBe(200)
    const releasedData = await releaseRes.json()
    expect(releasedData.transaction.status).toBe('pending')
    expect(releasedData.transaction.previous_status).toBeNull()
    expect(releasedData.transaction.hold_reason).toBeNull()
    expect(releasedData.transaction.held_at).toBeNull()

    // Releasing a non-held transaction fails with 400
    const badRelease = await app.request(`/api/transactions/${txId}/release`, { method: 'POST' })
    expect(badRelease.status).toBe(400)

    // Now that it's pending again and >30s old, status polling completes simulated PromptPay
    const paidStatus = await app.request(`/api/payment/status/${txId}`)
    expect(paidStatus.status).toBe(200)
    expect(await paidStatus.json()).toMatchObject({
      payment_id: txId,
      paid: true,
      status: 'paid',
    })
  })

  it('supports approving, holding paid transactions, releasing back to paid, and playing on Spotify', async () => {
    const createRes = await app.request('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 50,
        track_id: 'track-play-99',
        track_name: 'Night Drive',
        track_artist: 'Synth Duo',
        requester_name: 'Bob',
        payment_method: 'qr',
      }),
    })
    const { payment_id: txId } = await createRes.json()

    // Approve pending -> paid
    const approveRes = await app.request(`/api/transactions/${txId}/approve`, { method: 'POST' })
    expect(approveRes.status).toBe(200)
    const approvedData = await approveRes.json()
    expect(approvedData.transaction.status).toBe('paid')
    expect(approvedData.summary.total_revenue).toBe(50)

    // Hold a paid transaction -> moves from total_revenue into held_amount
    const holdPaidRes = await app.request(`/api/transactions/${txId}/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Explicit track review' }),
    })
    expect(holdPaidRes.status).toBe(200)
    const holdPaidData = await holdPaidRes.json()
    expect(holdPaidData.transaction.status).toBe('held')
    expect(holdPaidData.transaction.previous_status).toBe('paid')
    expect(holdPaidData.summary.total_revenue).toBe(0)
    expect(holdPaidData.summary.held_amount).toBe(50)

    // Play while held must be rejected
    const playHeld = await app.request(`/api/transactions/${txId}/play`, { method: 'POST' })
    expect(playHeld.status).toBe(400)
    expect((await playHeld.json()).error).toContain('on hold')

    // Release paid transaction -> returns to paid
    const releasePaid = await app.request(`/api/transactions/${txId}/release`, { method: 'POST' })
    expect(releasePaid.status).toBe(200)
    const releasedPaidData = await releasePaid.json()
    expect(releasedPaidData.transaction.status).toBe('paid')
    expect(releasedPaidData.summary.total_revenue).toBe(50)
    expect(releasedPaidData.summary.held_amount).toBe(0)

    // If Spotify playback fails, transaction must stay paid
    storeUserToken({ access_token: 'tok-ok', expires_in: 3600, refresh_token: 'ref-ok' })
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'Device offline' } }), { status: 404 })
    ) as unknown as typeof fetch

    const failedPlay = await app.request(`/api/transactions/${txId}/play`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: 'dev-99' }),
    })
    expect(failedPlay.status).toBe(404)
    const afterFail = await (await app.request(`/api/transactions/${txId}`)).json()
    expect(afterFail.transaction.status).toBe('paid')

    // Successful Spotify playback logs play and marks transaction completed
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/me/player/play?device_id=dev-99')) {
        return new Response(null, { status: 204 })
      }
      if (url.includes('/tracks/track-play-99')) {
        return Response.json({ name: 'Night Drive', artists: [{ name: 'Synth Duo' }] })
      }
      throw new Error('Unexpected fetch: ' + url)
    }) as unknown as typeof fetch

    const okPlay = await app.request(`/api/transactions/${txId}/play`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: 'dev-99', device_name: 'Bar Speaker' }),
    })
    expect(okPlay.status).toBe(200)
    const okPlayData = await okPlay.json()
    expect(okPlayData.ok).toBe(true)
    expect(okPlayData.transaction.status).toBe('completed')
    expect(okPlayData.transaction.completed_at).toBeTruthy()
    expect(okPlayData.summary.counts.completed).toBe(1)

    // Ledger received the play
    const ledger = await (await app.request('/spotify/play/ledger')).json()
    expect(ledger.now_playing[0]).toMatchObject({
      track_id: 'track-play-99',
      device_id: 'dev-99',
      device_name: 'Bar Speaker',
    })

    // Cannot hold or play an already completed transaction
    const holdCompleted = await app.request(`/api/transactions/${txId}/hold`, { method: 'POST' })
    expect(holdCompleted.status).toBe(400)
    const replayCompleted = await app.request(`/api/transactions/${txId}/play`, { method: 'POST' })
    expect(replayCompleted.status).toBe(400)
  })

  it('handles cancellation, refunds, and PayNoi webhooks on pending and held transactions', async () => {
    // 1. Unpaid transaction -> cancel becomes cancelled
    const r1 = await (await app.request('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 20,
        track_id: 'trk-cancel',
        track_name: 'Cancel Song',
        requester_name: 'Dan',
      }),
    })).json()
    const cancelPending = await app.request(`/api/transactions/${r1.payment_id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Changed mind' }),
    })
    expect(cancelPending.status).toBe(200)
    expect((await cancelPending.json()).transaction.status).toBe('cancelled')

    // 2. Webhook marks pending transaction paid
    const r2 = await (await app.request('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 30,
        track_id: 'trk-webhook-1',
        track_name: 'Webhook Track',
        requester_name: 'Eve',
      }),
    })).json()
    const wh1 = await app.request('/api/payment/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: r2.reference,
        status: 'paid',
        transaction_id: 'pn_101',
      }),
    })
    expect(wh1.status).toBe(200)
    expect(await wh1.json()).toEqual({ success: true, matched: true, transaction_id: r2.payment_id })

    const tx2AfterWh = await (await app.request(`/api/transactions/${r2.payment_id}`)).json()
    expect(tx2AfterWh.transaction.status).toBe('paid')
    expect(tx2AfterWh.transaction.external_transaction_id).toBe('pn_101')

    // Complete tx2, ensure cancel without refund fails, then refund succeeds
    const complete2 = await app.request(`/api/transactions/${r2.payment_id}/complete`, { method: 'POST' })
    expect(complete2.status).toBe(200)

    const cancelCompletedNoRefund = await app.request(`/api/transactions/${r2.payment_id}/cancel`, { method: 'POST' })
    expect(cancelCompletedNoRefund.status).toBe(400)

    const refundCompleted = await app.request(`/api/transactions/${r2.payment_id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refund: true, reason: 'Track skipped' }),
    })
    expect(refundCompleted.status).toBe(200)
    expect((await refundCompleted.json()).transaction.status).toBe('refunded')

    // 3. Webhook on a held transaction records payment while preserving hold
    const r3 = await (await app.request('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 40,
        track_id: 'trk-held-wh',
        track_name: 'Held Webhook Track',
        requester_name: 'Fay',
      }),
    })).json()
    await app.request(`/api/transactions/${r3.payment_id}/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Manual review' }),
    })
    const wh2 = await app.request('/api/payment/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: 'song_trk-held-wh_paynoi',
        status: 'success',
        transaction_id: 'pn_202',
      }),
    })
    expect(wh2.status).toBe(200)
    const tx3Held = await (await app.request(`/api/transactions/${r3.payment_id}`)).json()
    expect(tx3Held.transaction.status).toBe('held')
    expect(tx3Held.transaction.previous_status).toBe('paid')
    expect(tx3Held.transaction.paid_at).toBeTruthy()
    expect(tx3Held.transaction.external_transaction_id).toBe('pn_202')

    // Releasing after webhook paid restores straight to paid
    const rel3 = await app.request(`/api/transactions/${r3.payment_id}/release`, { method: 'POST' })
    expect(rel3.status).toBe(200)
    expect((await rel3.json()).transaction.status).toBe('paid')
  })

  it('persists held transactions across SQLite database close and reopen', async () => {
    const createRes = await app.request('/api/payment/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 35,
        track_id: 'trk-persist',
        track_name: 'Persistent Tune',
        requester_name: 'Grace',
      }),
    })
    const { payment_id: txId } = await createRes.json()

    await app.request(`/api/transactions/${txId}/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Disk persistence check' }),
    })

    // Switch to :memory: to close disk DB handle, then reopen disk DB
    process.env.MUSIC_BOX_DB = ':memory:'
    getDb()
    process.env.MUSIC_BOX_DB = tempDbPath
    getDb()

    const filteredRes = await app.request('/api/transactions?status=held')
    expect(filteredRes.status).toBe(200)
    const filteredData = await filteredRes.json()
    expect(filteredData.transactions).toHaveLength(1)
    expect(filteredData.transactions[0]).toMatchObject({
      id: txId,
      status: 'held',
      hold_reason: 'Disk persistence check',
      amount: 35,
    })
  })
})
