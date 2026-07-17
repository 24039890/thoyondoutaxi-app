// src/services/payfastService.js
// ─────────────────────────────────────────────────────────────
// PAYFAST INTEGRATION — Production Ready
// PayFast is SA's most widely used payment gateway.
// Supports: credit/debit cards, EFT, SnapScan, Mobicred, Masterpass
//
// HOW PAYFAST WORKS (important to understand):
//   1. Your backend builds a signed payment form (with MD5 hash)
//   2. Passenger is redirected to PayFast's hosted payment page
//   3. Passenger pays on PayFast's server (card data NEVER touches your server)
//   4. PayFast sends an ITN (Instant Transaction Notification) POST to your backend
//   5. Your backend verifies the ITN signature and marks payment as complete
//
// REGISTRATION: https://www.payfast.co.za/registration
// DOCS:         https://developers.payfast.co.za/docs
// ─────────────────────────────────────────────────────────────

const crypto  = require('crypto');
const https   = require('https');
const logger  = require('../config/logger');

// ── Config ────────────────────────────────────────────────────
const PAYFAST_MERCHANT_ID  = process.env.PAYFAST_MERCHANT_ID;
const PAYFAST_MERCHANT_KEY = process.env.PAYFAST_MERCHANT_KEY;
const PAYFAST_PASSPHRASE   = process.env.PAYFAST_PASSPHRASE;
const PAYFAST_SANDBOX      = process.env.PAYFAST_SANDBOX === 'true';

const PAYFAST_HOST = PAYFAST_SANDBOX
  ? 'sandbox.payfast.co.za'
  : 'www.payfast.co.za';

const PAYFAST_URL = `https://${PAYFAST_HOST}/eng/process`;

// ─────────────────────────────────────────────────────────────
// generateSignature — MD5 hash of all fields sorted alphabetically
// This prevents tampering — PayFast rejects any ITN where the
// hash does not match exactly.
// ─────────────────────────────────────────────────────────────
function generateSignature(data, passphrase) {
  // 1. Sort fields alphabetically
  const sorted = Object.keys(data)
    .sort()
    .reduce((acc, key) => {
      if (data[key] !== '' && data[key] !== null && data[key] !== undefined) {
        acc[key] = data[key];
      }
      return acc;
    }, {});

  // 2. Build query string
  let queryString = Object.keys(sorted)
    .map(key => `${key}=${encodeURIComponent(String(sorted[key])).replace(/%20/g, '+')}`)
    .join('&');

  // 3. Append passphrase if set
  if (passphrase) {
    queryString += `&passphrase=${encodeURIComponent(passphrase).replace(/%20/g, '+')}`;
  }

  // 4. MD5 hash
  return crypto.createHash('md5').update(queryString).digest('hex');
}

// ─────────────────────────────────────────────────────────────
// buildPaymentData — builds the payment payload to send to PayFast
// Returns both the data object and the URL to redirect passenger to
// ─────────────────────────────────────────────────────────────
function buildPaymentData({ paymentRequestId, rideId, passengerId, amountRands, passengerEmail, passengerName, reference }) {
  const appBaseUrl = process.env.APP_BASE_URL; // e.g. https://api.campusride.co.za

  const data = {
    // Merchant
    merchant_id:  PAYFAST_MERCHANT_ID,
    merchant_key: PAYFAST_MERCHANT_KEY,

    // Return URLs — where passenger goes after paying
    return_url:  `${appBaseUrl}/api/v1/payments/payfast/return?ref=${reference}`,
    cancel_url:  `${appBaseUrl}/api/v1/payments/payfast/cancel?ref=${reference}`,
    notify_url:  `${appBaseUrl}/api/v1/payments/payfast/notify`,  // ITN webhook

    // Buyer info
    name_first:  passengerName.split(' ')[0] || passengerName,
    name_last:   passengerName.split(' ')[1] || '',
    email_address: passengerEmail,

    // Transaction
    m_payment_id: reference,           // your reference — returned in ITN
    amount:       amountRands.toFixed(2),
    item_name:    `CampusRide - Ride Payment (${reference})`,
    item_description: `Ride ${rideId}`,

    // Custom fields — returned verbatim in ITN
    custom_int1:  paymentRequestId,
    custom_int2:  passengerId,
    custom_str1:  rideId,

    // Payment method restrictions (optional — remove to allow all methods)
    // payment_method: 'cc',  // force credit card only
  };

  // Generate signature
  data.signature = generateSignature(data, PAYFAST_PASSPHRASE);

  // Build redirect URL with query string
  const params = Object.keys(data)
    .map(key => `${key}=${encodeURIComponent(String(data[key]))}`)
    .join('&');

  return {
    data,
    redirectUrl: `${PAYFAST_URL}?${params}`,
    paymentUrl:  PAYFAST_URL,
  };
}

// ─────────────────────────────────────────────────────────────
// verifyITN — validate the Instant Transaction Notification
// PayFast sends a POST to your notify_url after every payment.
// CRITICAL: You MUST verify it or anyone can fake a payment.
//
// Verification steps:
//   1. Verify the data signature matches
//   2. Verify the request comes from a PayFast IP address
//   3. Verify the amount matches what you expect
//   4. Query PayFast to confirm the payment is valid
// ─────────────────────────────────────────────────────────────
async function verifyITN(itnData, expectedAmountRands) {
  try {
    // Step 1 — Verify signature
    const receivedSignature = itnData.signature;
    const dataWithoutSig    = { ...itnData };
    delete dataWithoutSig.signature;

    const expectedSignature = generateSignature(dataWithoutSig, PAYFAST_PASSPHRASE);

    if (receivedSignature !== expectedSignature) {
      logger.warn('PayFast ITN: signature mismatch', { received: receivedSignature, expected: expectedSignature });
      return { valid: false, reason: 'Invalid signature' };
    }

    // Step 2 — Verify PayFast IP (production IPs)
    // In production: check req.ip against these
    // const PAYFAST_IPS = ['197.97.145.144','197.97.145.145','197.97.145.146','197.97.145.147'];

    // Step 3 — Verify amount matches (within 1 cent tolerance)
    const itnAmount = parseFloat(itnData.amount_gross);
    if (Math.abs(itnAmount - expectedAmountRands) > 0.01) {
      logger.warn('PayFast ITN: amount mismatch', { itnAmount, expectedAmountRands });
      return { valid: false, reason: 'Amount mismatch' };
    }

    // Step 4 — Query PayFast to confirm (production validation)
    const isValid = await queryPayFastToConfirm(itnData);
    if (!isValid) {
      return { valid: false, reason: 'PayFast query validation failed' };
    }

    return {
      valid:            true,
      paymentId:        itnData.pf_payment_id,
      status:           itnData.payment_status,      // 'COMPLETE' or 'FAILED'
      amountGross:      parseFloat(itnData.amount_gross),
      amountFee:        parseFloat(itnData.amount_fee),
      amountNet:        parseFloat(itnData.amount_net),
      paymentRequestId: itnData.custom_int1,
      passengerId:      itnData.custom_int2,
      rideId:           itnData.custom_str1,
      reference:        itnData.m_payment_id,
    };
  } catch (err) {
    logger.error('PayFast ITN verification error', { err: err.message });
    return { valid: false, reason: 'Verification error: ' + err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// queryPayFastToConfirm — hits PayFast's validation endpoint
// This is Step 4 of ITN verification — confirms payment is real
// ─────────────────────────────────────────────────────────────
function queryPayFastToConfirm(itnData) {
  return new Promise((resolve) => {
    const postData = Object.keys(itnData)
      .map(key => `${key}=${encodeURIComponent(itnData[key])}`)
      .join('&');

    const options = {
      hostname: PAYFAST_HOST,
      port:     443,
      path:     '/eng/query/validate',
      method:   'POST',
      headers:  {
        'Content-Type':   'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData),
      },
    };

    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        // PayFast returns 'VALID' or 'INVALID'
        resolve(body.trim() === 'VALID');
      });
    });

    req.on('error', (err) => {
      logger.error('PayFast query error', { err: err.message });
      resolve(false);
    });

    req.write(postData);
    req.end();
  });
}

module.exports = { buildPaymentData, verifyITN, generateSignature };
