// src/controllers/paymentController.js
// ─────────────────────────────────────────────────────────────
// PAYMENT CONTROLLER — PayFast + Ozow (South Africa)
// NO STRIPE. Fully SA-compliant.
//
// Payment flow:
//   1. Driver finishes ride → enters agreed fare (e.g. R25)
//   2. POST /payments/request  → creates PaymentRequest (R25 + R3 = R28)
//   3. Socket notifies passenger → PaymentScreen opens
//   4. Passenger chooses method: PayFast (card/EFT) or Ozow (instant EFT)
//   5. POST /payments/initiate → backend builds signed payment URL
//   6. Frontend opens the URL in a WebView
//   7. Passenger pays on PayFast/Ozow's hosted page
//   8. PayFast/Ozow POSTs ITN/webhook to our backend
//   9. Backend verifies → marks paid → triggers instant driver payout
//   10. Socket notifies both driver (money sent) and passenger (receipt)
// ─────────────────────────────────────────────────────────────

const { supabaseAdmin }   = require('../config/supabase');
const payfastService      = require('../services/payfastService');
const ozowService         = require('../services/ozowService');
const payoutService       = require('../services/payoutService');
const notifyService       = require('../services/notificationService');
const logger              = require('../config/logger');
const AppError            = require('../utils/AppError');

const PLATFORM_FEE_CENTS = 300; // R3.00 flat platform fee per ride

// ─────────────────────────────────────────────────────────────
// requestPayment — DRIVER calls this to send payment request
// ─────────────────────────────────────────────────────────────
const requestPayment = async (req, res, next) => {
  const { rideId, agreedAmountRands } = req.body;
  const { id: driverId } = req.user;

  if (!agreedAmountRands || agreedAmountRands < 1 || agreedAmountRands > 500) {
    return next(new AppError('Agreed amount must be between R1 and R500', 400));
  }

  // Verify driver is on this ride
  const { data: ride, error: rideErr } = await supabaseAdmin
    .from('rides')
    .select('id, passenger_id, driver_id, status')
    .eq('id', rideId)
    .eq('driver_id', driverId)
    .single();

  if (rideErr || !ride) return next(new AppError('Ride not found or not assigned to you', 404));

  if (!['accepted', 'arrived', 'in_progress'].includes(ride.status)) {
    return next(new AppError('Payment can only be requested during an active ride', 400));
  }

  // Prevent spam — max 3 payment requests per ride
  const { count } = await supabaseAdmin
    .from('payment_requests')
    .select('id', { count: 'exact', head: true })
    .eq('ride_id', rideId);

  if (count >= 3) {
    return next(new AppError('Maximum 3 payment requests per ride reached', 429));
  }

  const agreedCents = Math.round(agreedAmountRands * 100);
  const totalCents  = agreedCents + PLATFORM_FEE_CENTS;
  const reference   = `CR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  const { data: payReq, error: prErr } = await supabaseAdmin
    .from('payment_requests')
    .insert({
      ride_id:              rideId,
      driver_id:            driverId,
      passenger_id:         ride.passenger_id,
      agreed_amount_cents:  agreedCents,
      platform_fee_cents:   PLATFORM_FEE_CENTS,
      total_amount_cents:   totalCents,
      status:               'pending',
      reference,
      expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(), // 15 min
    })
    .select('id, reference, total_amount_cents')
    .single();

  if (prErr) throw prErr;

  // Update ride status
  await supabaseAdmin.from('rides').update({ status: 'payment_requested' }).eq('id', rideId);

  // Notify passenger via socket and push notification
  req.app.get('io')?.to(`user:${ride.passenger_id}`).emit('payment:requested', {
    paymentRequestId:  payReq.id,
    rideId,
    agreedAmountRands: agreedCents  / 100,
    platformFeeRands:  PLATFORM_FEE_CENTS / 100,
    totalAmountRands:  totalCents   / 100,
    reference,
    expiresAt:         new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  });

  await notifyService.sendToUser(ride.passenger_id, {
    title: '💳 Payment Requested',
    body:  `Driver is requesting R${(totalCents / 100).toFixed(2)}. Tap to pay.`,
    data:  { type: 'payment_request', paymentRequestId: payReq.id, rideId },
  });

  logger.info('Payment requested', { rideId, driverId, passengerId: ride.passenger_id, totalCents, reference });

  res.status(201).json({
    success: true,
    message: 'Payment request sent to passenger.',
    data: {
      paymentRequestId: payReq.id,
      reference,
      totalAmountRands: totalCents / 100,
    },
  });
};

// ─────────────────────────────────────────────────────────────
// initiatePayment — PASSENGER calls this to start payment
// Returns a URL to open in WebView (PayFast or Ozow hosted page)
// ─────────────────────────────────────────────────────────────
const initiatePayment = async (req, res, next) => {
  const { paymentRequestId, method } = req.body; // method: 'payfast' | 'ozow'
  const { id: passengerId } = req.user;

  if (!['payfast', 'ozow'].includes(method)) {
    return next(new AppError("Payment method must be 'payfast' or 'ozow'", 400));
  }

  // Fetch payment request
  const { data: payReq, error: prErr } = await supabaseAdmin
    .from('payment_requests')
    .select(`
      id, ride_id, driver_id, agreed_amount_cents,
      platform_fee_cents, total_amount_cents,
      status, expires_at, reference
    `)
    .eq('id', paymentRequestId)
    .eq('passenger_id', passengerId)
    .single();

  if (prErr || !payReq) return next(new AppError('Payment request not found', 404));
  if (payReq.status !== 'pending') return next(new AppError(`Payment already ${payReq.status}`, 409));
  if (new Date(payReq.expires_at) < new Date()) {
    return next(new AppError('Payment request expired. Ask driver to send a new one.', 410));
  }

  // Fetch passenger details for payment page
  const { data: passenger } = await supabaseAdmin
    .from('users')
    .select('email, first_name, last_name')
    .eq('id', passengerId)
    .single();

  const totalAmountRands = payReq.total_amount_cents / 100;
  const passengerName    = `${passenger.first_name} ${passenger.last_name}`;

  let paymentUrl;

  if (method === 'payfast') {
    const result = payfastService.buildPaymentData({
      paymentRequestId: payReq.id,
      rideId:           payReq.ride_id,
      passengerId,
      amountRands:      totalAmountRands,
      passengerEmail:   passenger.email,
      passengerName,
      reference:        payReq.reference,
    });
    paymentUrl = result.redirectUrl;
  } else {
    const result = await ozowService.buildPaymentLink({
      paymentRequestId: payReq.id,
      rideId:           payReq.ride_id,
      passengerId,
      amountRands:      totalAmountRands,
      passengerEmail:   passenger.email,
      reference:        payReq.reference,
    });
    paymentUrl = result.paymentUrl;
  }

  // Mark as 'processing' to prevent double-payment
  await supabaseAdmin
    .from('payment_requests')
    .update({ status: 'processing', payment_method_type: method })
    .eq('id', paymentRequestId);

  logger.info('Payment initiated', { paymentRequestId, method, passengerId, totalAmountRands });

  res.json({
    success: true,
    data: {
      paymentUrl,
      method,
      totalAmountRands,
      reference: payReq.reference,
      message: method === 'payfast'
        ? 'You will be redirected to PayFast to complete your payment by card, EFT, or SnapScan.'
        : 'You will be redirected to Ozow for instant EFT from your bank.',
    },
  });
};

// ─────────────────────────────────────────────────────────────
// handlePayFastITN — PayFast Instant Transaction Notification
// PayFast POSTs here after every payment (success or failure)
// CRITICAL: Must respond with HTTP 200 within 30 seconds
// ─────────────────────────────────────────────────────────────
const handlePayFastITN = async (req, res) => {
  // Respond 200 immediately — PayFast requires this
  res.status(200).send('OK');

  const itnData = req.body;
  logger.info('PayFast ITN received', { reference: itnData.m_payment_id, status: itnData.payment_status });

  // Fetch the payment request to get expected amount
  const { data: payReq } = await supabaseAdmin
    .from('payment_requests')
    .select('id, ride_id, driver_id, passenger_id, agreed_amount_cents, total_amount_cents, status, reference')
    .eq('reference', itnData.m_payment_id)
    .single()
    .catch(() => ({ data: null }));

  if (!payReq) {
    logger.warn('PayFast ITN: payment request not found', { reference: itnData.m_payment_id });
    return;
  }

  if (payReq.status === 'paid') {
    logger.info('PayFast ITN: already processed, ignoring duplicate', { reference: payReq.reference });
    return;
  }

  // Verify the ITN
  const verification = await payfastService.verifyITN(itnData, payReq.total_amount_cents / 100);

  if (!verification.valid) {
    logger.warn('PayFast ITN: verification failed', { reason: verification.reason, reference: payReq.reference });
    await supabaseAdmin.from('payment_requests').update({ status: 'failed' }).eq('id', payReq.id);
    return;
  }

  if (verification.status !== 'COMPLETE') {
    logger.info('PayFast ITN: payment not complete', { status: verification.status });
    await supabaseAdmin.from('payment_requests').update({ status: 'failed' }).eq('id', payReq.id);
    return;
  }

  // ── Payment confirmed — process everything ──
  await processConfirmedPayment({
    payReq,
    processorRef:    verification.paymentId,
    processorMethod: 'payfast',
    io:              req.app.get('io'),
  });
};

// ─────────────────────────────────────────────────────────────
// handleOzowNotify — Ozow webhook notification
// ─────────────────────────────────────────────────────────────
const handleOzowNotify = async (req, res) => {
  res.status(200).send('OK');

  const webhookData = req.body;
  logger.info('Ozow webhook received', { ref: webhookData.TransactionRef, status: webhookData.Status });

  const { data: payReq } = await supabaseAdmin
    .from('payment_requests')
    .select('id, ride_id, driver_id, passenger_id, agreed_amount_cents, total_amount_cents, status, reference')
    .eq('reference', webhookData.TransactionRef)
    .single()
    .catch(() => ({ data: null }));

  if (!payReq || payReq.status === 'paid') return;

  const verification = ozowService.verifyWebhook(webhookData);

  if (!verification.valid || !verification.isComplete) {
    logger.info('Ozow webhook: not a completed payment', { status: webhookData.Status });
    if (!verification.isComplete && !verification.isCancelled) {
      await supabaseAdmin.from('payment_requests').update({ status: 'failed' }).eq('id', payReq.id);
    }
    return;
  }

  await processConfirmedPayment({
    payReq,
    processorRef:    verification.transactionId,
    processorMethod: 'ozow',
    io:              req.app.get('io'),
  });
};

// ─────────────────────────────────────────────────────────────
// processConfirmedPayment — shared logic after payment confirmed
// Called by both PayFast ITN and Ozow webhook handlers
// ─────────────────────────────────────────────────────────────
const processConfirmedPayment = async ({ payReq, processorRef, processorMethod, io }) => {
  try {
    // 1. Mark payment as paid
    await supabaseAdmin
      .from('payment_requests')
      .update({
        status:           'paid',
        processor_ref:    processorRef,
        payment_method_type: processorMethod,
        paid_at:          new Date().toISOString(),
      })
      .eq('id', payReq.id);

    // 2. Mark ride as completed
    await supabaseAdmin
      .from('rides')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', payReq.ride_id);

    // 3. Re-enable driver (available for next ride)
    await supabaseAdmin
      .from('driver_profiles')
      .update({ is_online: true })
      .eq('user_id', payReq.driver_id);

    // 4. INSTANT DRIVER PAYOUT
    const payout = await payoutService.processDriverPayout({
      paymentRequestId: payReq.id,
      driverId:         payReq.driver_id,
      agreedAmountCents: payReq.agreed_amount_cents,
      reference:        payReq.reference,
    });

    // 5. Notify driver — payment received + payout info
    const payoutMsg = payout.method === 'instant'
      ? `R${payout.amountRands.toFixed(2)} sent to your bank account instantly.`
      : `R${payout.amountRands.toFixed(2)} added to your earnings. Daily payout scheduled.`;

    await notifyService.sendToUser(payReq.driver_id, {
      title: '⚡ Payment Received!',
      body:  payoutMsg,
      data:  { type: 'payment_received', rideId: payReq.ride_id, amountRands: payout.amountRands },
    });

    io?.to(`user:${payReq.driver_id}`).emit('payment:confirmed', {
      rideId:       payReq.ride_id,
      amountRands:  payout.amountRands,
      payoutMethod: payout.method,
      reference:    payReq.reference,
    });

    // 6. Notify passenger — receipt
    io?.to(`user:${payReq.passenger_id}`).emit('payment:receipt', {
      rideId:           payReq.ride_id,
      totalAmountRands: payReq.total_amount_cents / 100,
      agreedAmountRands: payReq.agreed_amount_cents / 100,
      platformFeeRands:  payReq.platform_fee_cents / 100,
      reference:        payReq.reference,
      method:           processorMethod,
    });

    logger.info('Payment fully processed', {
      paymentRequestId: payReq.id,
      processorMethod,
      processorRef,
      totalCents:   payReq.total_amount_cents,
      driverCents:  payReq.agreed_amount_cents,
      platformCents: payReq.platform_fee_cents,
      payoutMethod: payout.method,
    });
  } catch (err) {
    logger.error('processConfirmedPayment failed', { err: err.message, paymentRequestId: payReq.id });
  }
};

// ─────────────────────────────────────────────────────────────
// getPaymentHistory — paginated list for passenger or driver
// ─────────────────────────────────────────────────────────────
const getPaymentHistory = async (req, res) => {
  const { id: userId, role } = req.user;
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * Math.min(limit, 50);

  let query = supabaseAdmin
    .from('payment_requests')
    .select(`
      id, agreed_amount_cents, platform_fee_cents, total_amount_cents,
      status, reference, payment_method_type, paid_at, created_at,
      rides(pickup_address, dropoff_address)
    `, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (role === 'passenger') query = query.eq('passenger_id', userId);
  if (role === 'driver')    query = query.eq('driver_id',    userId);

  const { data, error, count } = await query;
  if (error) throw error;

  res.json({
    success: true,
    data: {
      payments: (data || []).map(p => ({
        ...p,
        totalAmountRands:   p.total_amount_cents   / 100,
        agreedAmountRands:  p.agreed_amount_cents   / 100,
        platformFeeRands:   p.platform_fee_cents    / 100,
      })),
      pagination: { total: count, page: +page, limit: +limit, totalPages: Math.ceil(count / limit) },
    },
  });
};

// ─────────────────────────────────────────────────────────────
// getDriverPayouts — driver's payout history
// ─────────────────────────────────────────────────────────────
const getDriverPayouts = async (req, res) => {
  const { id: driverId } = req.user;
  const { page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  const { data, error, count } = await supabaseAdmin
    .from('driver_payouts')
    .select(`
      id, amount_cents, status, payout_method, bank_name, bank_account_last4,
      initiated_at, completed_at, failed_reason,
      payment_requests(reference, rides(pickup_address, dropoff_address))
    `, { count: 'exact' })
    .eq('driver_id', driverId)
    .order('initiated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  res.json({
    success: true,
    data: {
      payouts: (data || []).map(p => ({
        ...p,
        amountRands:  p.amount_cents / 100,
        methodLabel:  p.payout_method === 'ozow_instant' ? '⚡ Instant (Ozow)' : '🕐 Batch EFT',
      })),
      pagination: { total: count, page: +page, limit: +limit },
    },
  });
};

// ─────────────────────────────────────────────────────────────
// PayFast return/cancel pages — shown after redirect
// ─────────────────────────────────────────────────────────────
const handlePayFastReturn = (req, res) => {
  const { ref } = req.query;
  // Redirect to app deep link
  res.redirect(`uniride://payment/success?ref=${ref}`);
};

const handlePayFastCancel = (req, res) => {
  const { ref } = req.query;
  res.redirect(`uniride://payment/cancelled?ref=${ref}`);
};

const handleOzowSuccess = (req, res) => {
  res.redirect(`uniride://payment/success?method=ozow`);
};

const handleOzowCancel  = (req, res) => {
  res.redirect(`uniride://payment/cancelled?method=ozow`);
};

const handleOzowError   = (req, res) => {
  res.redirect(`uniride://payment/error?method=ozow`);
};

module.exports = {
  requestPayment,
  initiatePayment,
  handlePayFastITN,
  handlePayFastReturn,
  handlePayFastCancel,
  handleOzowNotify,
  handleOzowSuccess,
  handleOzowCancel,
  handleOzowError,
  getPaymentHistory,
  getDriverPayouts,
};
