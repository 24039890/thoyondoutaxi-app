// src/services/payoutService.js
// ─────────────────────────────────────────────────────────────
// INSTANT DRIVER PAYOUT SERVICE
//
// When passenger pays → this service fires immediately.
// Money flow:
//   Passenger pays R28 (R25 agreed + R3 platform fee)
//   ↓
//   payoutService.processDriverPayout() is called
//   ↓
//   R25 is transferred to driver's bank account via Ozow PayOut API
//   R3  stays in CampusRide's account (platform revenue)
//
// PAYOUT METHOD:
//   Ozow has a PayOut (disbursement) API for sending money to SA bank accounts.
//   This requires a separate Ozow PayOut account approval.
//   While waiting for that approval, we use BATCH_MODE (accumulate in DB, manual EFT daily).
//
// PAYOUT_MODE env variable:
//   'instant' — use Ozow PayOut API (requires Ozow PayOut account)
//   'batch'   — accumulate earnings in DB, process daily batch EFT (default for MVP)
// ─────────────────────────────────────────────────────────────

const axios           = require('axios');
const crypto          = require('crypto');
const { supabaseAdmin } = require('../config/supabase');
const logger          = require('../config/logger');

const OZOW_API_KEY      = process.env.OZOW_API_KEY;
const OZOW_PRIVATE_KEY  = process.env.OZOW_PRIVATE_KEY;
const OZOW_SITE_CODE    = process.env.OZOW_SITE_CODE;
const PAYOUT_MODE       = process.env.PAYOUT_MODE || 'batch';

const OZOW_BASE_URL = process.env.OZOW_SANDBOX === 'true'
  ? 'https://stagingapi.ozow.com'
  : 'https://api.ozow.com';

// ─────────────────────────────────────────────────────────────
// processDriverPayout — called immediately after passenger pays
// ─────────────────────────────────────────────────────────────
async function processDriverPayout({ paymentRequestId, driverId, agreedAmountCents, reference }) {
  const agreedAmountRands = agreedAmountCents / 100;

  logger.info('Processing driver payout', {
    paymentRequestId, driverId, agreedAmountRands, mode: PAYOUT_MODE,
  });

  // Fetch driver's bank account details
  const { data: driverProfile, error: dpErr } = await supabaseAdmin
    .from('driver_profiles')
    .select('bank_name, bank_account_number, bank_account_type, bank_holder_name, bank_verified')
    .eq('user_id', driverId)
    .single();

  if (dpErr || !driverProfile) {
    logger.error('Payout: driver profile not found', { driverId });
    throw new Error('Driver bank profile not found');
  }

  if (!driverProfile.bank_verified) {
    logger.warn('Payout: driver bank not verified — using batch mode', { driverId });
    return await processBatchPayout({ paymentRequestId, driverId, agreedAmountCents, driverProfile, reference });
  }

  if (PAYOUT_MODE === 'instant') {
    return await processInstantPayout({ paymentRequestId, driverId, agreedAmountCents, driverProfile, reference });
  } else {
    return await processBatchPayout({ paymentRequestId, driverId, agreedAmountCents, driverProfile, reference });
  }
}

// ─────────────────────────────────────────────────────────────
// processInstantPayout — Ozow PayOut API
// Requires: Ozow PayOut account (apply at ozow.com)
// ─────────────────────────────────────────────────────────────
async function processInstantPayout({ paymentRequestId, driverId, agreedAmountCents, driverProfile, reference }) {
  const amountRands = agreedAmountCents / 100;

  // Build Ozow PayOut request
  const payoutRef = `CPR-${reference}`;

  const hashInput = [
    OZOW_SITE_CODE,
    payoutRef,
    amountRands.toFixed(2),
    driverProfile.bank_account_number,
    driverProfile.bank_name,
    driverProfile.bank_account_type || 'current',
    driverProfile.bank_holder_name,
    OZOW_PRIVATE_KEY,
  ].join('');

  const hashCheck = crypto.createHash('sha512').update(hashInput).digest('hex').toUpperCase();

  const payoutPayload = {
    SiteCode:         OZOW_SITE_CODE,
    PaymentReference: payoutRef,
    Amount:           amountRands.toFixed(2),
    AccountNumber:    driverProfile.bank_account_number,
    BankName:         normaliseBankName(driverProfile.bank_name),
    AccountType:      driverProfile.bank_account_type || 'current',
    AccountHolder:    driverProfile.bank_holder_name,
    Description:      `CampusRide driver payout - ${reference}`,
    HashCheck:        hashCheck,
  };

  let ozowPayoutId = null;
  let payoutStatus = 'processing';

  try {
    const response = await axios.post(`${OZOW_BASE_URL}/payout`, payoutPayload, {
      headers: { 'Content-Type': 'application/json', 'ApiKey': OZOW_API_KEY },
      timeout: 15000,
    });

    ozowPayoutId = response.data?.payoutId;
    payoutStatus = 'paid';

    logger.info('Instant payout initiated via Ozow', { driverId, amountRands, ozowPayoutId });
  } catch (err) {
    logger.error('Ozow instant payout failed — falling back to batch', { err: err.message });
    // Fall back to batch if Ozow payout fails
    return await processBatchPayout({ paymentRequestId, driverId, agreedAmountCents, driverProfile, reference });
  }

  // Record payout in database
  const { data: payout } = await supabaseAdmin
    .from('driver_payouts')
    .insert({
      driver_id:           driverId,
      payment_request_id:  paymentRequestId,
      amount_cents:        agreedAmountCents,
      status:              payoutStatus,
      payout_method:       'ozow_instant',
      ozow_payout_id:      ozowPayoutId,
      bank_name:           driverProfile.bank_name,
      bank_account_last4:  driverProfile.bank_account_number?.slice(-4) || '****',
      initiated_at:        new Date().toISOString(),
      completed_at:        payoutStatus === 'paid' ? new Date().toISOString() : null,
    })
    .select('id')
    .single();

  // Update driver total earnings
  await incrementDriverEarnings(driverId, agreedAmountCents);

  return { payoutId: payout.id, method: 'instant', amountRands: agreedAmountCents / 100 };
}

// ─────────────────────────────────────────────────────────────
// processBatchPayout — accumulates earnings in DB
// Admin processes a batch EFT at the end of each day.
// This is the DEFAULT mode for the MVP until Ozow PayOut is approved.
// ─────────────────────────────────────────────────────────────
async function processBatchPayout({ paymentRequestId, driverId, agreedAmountCents, driverProfile, reference }) {
  const { data: payout } = await supabaseAdmin
    .from('driver_payouts')
    .insert({
      driver_id:           driverId,
      payment_request_id:  paymentRequestId,
      amount_cents:        agreedAmountCents,
      status:              'pending_batch',   // admin sees these in dashboard
      payout_method:       'manual_eft',
      bank_name:           driverProfile.bank_name,
      bank_account_last4:  driverProfile.bank_account_number?.slice(-4) || '****',
      initiated_at:        new Date().toISOString(),
    })
    .select('id')
    .single();

  // Update driver total earnings (they can see it in the app even if not transferred yet)
  await incrementDriverEarnings(driverId, agreedAmountCents);

  logger.info('Batch payout recorded', {
    driverId, amountRands: agreedAmountCents / 100, reference,
  });

  return { payoutId: payout?.id, method: 'batch', amountRands: agreedAmountCents / 100 };
}

// ─────────────────────────────────────────────────────────────
// incrementDriverEarnings — updates the driver's running total
// ─────────────────────────────────────────────────────────────
async function incrementDriverEarnings(driverId, amountCents) {
  // Use Supabase RPC to atomically increment (prevents race conditions)
  const { error } = await supabaseAdmin.rpc('increment_driver_earnings', {
    p_driver_id:    driverId,
    p_amount_cents: amountCents,
  });

  if (error) {
    logger.error('Failed to increment driver earnings', { driverId, amountCents, error });
  }
}

// ─────────────────────────────────────────────────────────────
// normaliseBankName — maps common names to Ozow's expected format
// ─────────────────────────────────────────────────────────────
function normaliseBankName(name) {
  const map = {
    'fnb':          'FNB',
    'first national': 'FNB',
    'standard':     'StandardBank',
    'standard bank':'StandardBank',
    'absa':         'Absa',
    'nedbank':      'Nedbank',
    'capitec':      'Capitec',
    'investec':     'Investec',
    'tyme':         'TymeBank',
    'tymebank':     'TymeBank',
    'bidvest':      'Bidvest',
    'discovery':    'DiscoveryBank',
  };
  return map[name?.toLowerCase().trim()] || name;
}

module.exports = { processDriverPayout, processBatchPayout };
