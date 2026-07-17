// src/services/ozowService.js
// ─────────────────────────────────────────────────────────────
// OZOW INTEGRATION — Production Ready
// Ozow is SA's leading instant EFT gateway.
// Passengers pay directly from their bank account — no card needed.
// Works with: FNB, Standard Bank, ABSA, Nedbank, Capitec, Investec, Bidvest, TymeBank
//
// HOW OZOW WORKS:
//   1. Your backend builds a signed payment link
//   2. Passenger is redirected to Ozow's banking portal
//   3. Passenger selects their bank and logs in (on Ozow's server)
//   4. Ozow sends a webhook notification to your backend
//   5. Your backend verifies and marks payment complete
//
// REGISTRATION: https://ozow.com/contact/
// DOCS:         https://hub.ozow.com/
// ─────────────────────────────────────────────────────────────

const crypto = require('crypto');
const axios  = require('axios');
const logger = require('../config/logger');

// ── Config ────────────────────────────────────────────────────
const OZOW_SITE_CODE   = process.env.OZOW_SITE_CODE;
const OZOW_PRIVATE_KEY = process.env.OZOW_PRIVATE_KEY;
const OZOW_API_KEY     = process.env.OZOW_API_KEY;
const OZOW_SANDBOX     = process.env.OZOW_SANDBOX === 'true';

const OZOW_BASE_URL = OZOW_SANDBOX
  ? 'https://stagingapi.ozow.com'
  : 'https://api.ozow.com';

const OZOW_PAYMENT_URL = OZOW_SANDBOX
  ? 'https://staging.ozow.com'
  : 'https://pay.ozow.com';

// ─────────────────────────────────────────────────────────────
// generateHashCheck — SHA512 hash for Ozow request signing
// Ozow uses SHA512 (stronger than PayFast's MD5)
// ─────────────────────────────────────────────────────────────
function generateHashCheck(fields) {
  // Concatenate in exact Ozow-specified order
  const concatenated = fields.join('') + OZOW_PRIVATE_KEY;
  return crypto.createHash('sha512').update(concatenated).digest('hex').toUpperCase();
}

// ─────────────────────────────────────────────────────────────
// buildPaymentLink — creates an Ozow payment URL
// Passenger is redirected here to complete instant EFT
// ─────────────────────────────────────────────────────────────
async function buildPaymentLink({ paymentRequestId, rideId, passengerId, amountRands, passengerEmail, reference }) {
  const appBaseUrl   = process.env.APP_BASE_URL;
  const amountStr    = amountRands.toFixed(2);
  const countryCode  = 'ZA';
  const currencyCode = 'ZAR';
  const bankRef      = reference.substring(0, 20); // Ozow max 20 chars

  // Hash fields — ORDER IS CRITICAL (Ozow specifies exact order)
  const hashFields = [
    OZOW_SITE_CODE,
    countryCode,
    currencyCode,
    amountStr,
    amountStr,      // transactionAmount and amount are the same here
    bankRef,
    `${appBaseUrl}/api/v1/payments/ozow/cancel`,
    `${appBaseUrl}/api/v1/payments/ozow/success`,
    `${appBaseUrl}/api/v1/payments/ozow/error`,
    `${appBaseUrl}/api/v1/payments/ozow/notify`,
    'false',        // isTest
  ];

  const hashCheck = generateHashCheck(hashFields);

  const payload = {
    SiteCode:          OZOW_SITE_CODE,
    CountryCode:       countryCode,
    CurrencyCode:      currencyCode,
    Amount:            amountStr,
    TransactionAmount: amountStr,
    BankReference:     bankRef,
    Customer:          passengerEmail,
    CancelUrl:         `${appBaseUrl}/api/v1/payments/ozow/cancel`,
    SuccessUrl:        `${appBaseUrl}/api/v1/payments/ozow/success`,
    ErrorUrl:          `${appBaseUrl}/api/v1/payments/ozow/error`,
    NotifyUrl:         `${appBaseUrl}/api/v1/payments/ozow/notify`,
    IsTest:            OZOW_SANDBOX,
    HashCheck:         hashCheck,
    // Optional: pass metadata to retrieve in webhook
    Optional1:         paymentRequestId,
    Optional2:         rideId,
    Optional3:         passengerId,
  };

  try {
    // Request a payment link from Ozow API
    const response = await axios.post(`${OZOW_BASE_URL}/postpaymentrequest`, payload, {
      headers: {
        'Content-Type': 'application/json',
        'ApiKey':       OZOW_API_KEY,
      },
      timeout: 10000,
    });

    if (!response.data?.url) {
      throw new Error('Ozow did not return a payment URL');
    }

    logger.info('Ozow payment link created', { reference, url: response.data.url });

    return {
      paymentUrl:    response.data.url,
      transactionId: response.data.transactionId || null,
      reference,
    };
  } catch (err) {
    logger.error('Ozow buildPaymentLink failed', { err: err.message, reference });
    throw new Error(`Failed to create Ozow payment link: ${err.message}`);
  }
}

// ─────────────────────────────────────────────────────────────
// verifyWebhook — validate Ozow webhook notification
// Called when Ozow POSTs to your /ozow/notify endpoint
// CRITICAL: Verify hash or anyone can fake a payment
// ─────────────────────────────────────────────────────────────
function verifyWebhook(webhookData) {
  try {
    const {
      SiteCode, TransactionId, TransactionRef, Amount,
      Status, Optional1, Optional2, Optional3,
      HashCheck: receivedHash,
    } = webhookData;

    // Ozow webhook hash fields — exact order from Ozow docs
    const hashFields = [
      SiteCode,
      TransactionId   || '',
      TransactionRef  || '',
      Amount          || '',
      Optional1       || '',
      Optional2       || '',
      Optional3       || '',
      Status          || '',
    ];

    const expectedHash = generateHashCheck(hashFields);

    if (receivedHash?.toUpperCase() !== expectedHash) {
      logger.warn('Ozow webhook: hash mismatch', { received: receivedHash, expected: expectedHash });
      return { valid: false, reason: 'Invalid hash' };
    }

    const isComplete = Status === 'Complete';
    const isCancelled = Status === 'Cancelled';

    return {
      valid:            true,
      status:           Status,         // 'Complete', 'Cancelled', 'Error', 'PendingInvestigation'
      isComplete,
      isCancelled,
      transactionId:    TransactionId,
      reference:        TransactionRef,
      amountRands:      parseFloat(Amount),
      paymentRequestId: Optional1,
      rideId:           Optional2,
      passengerId:      Optional3,
    };
  } catch (err) {
    logger.error('Ozow webhook verification error', { err: err.message });
    return { valid: false, reason: 'Verification error: ' + err.message };
  }
}

// ─────────────────────────────────────────────────────────────
// getTransactionStatus — query Ozow API for live transaction status
// Use this if webhook was missed or to double-check
// ─────────────────────────────────────────────────────────────
async function getTransactionStatus(transactionId) {
  try {
    const response = await axios.get(`${OZOW_BASE_URL}/gettransaction`, {
      params:  { siteCode: OZOW_SITE_CODE, transactionId },
      headers: { 'ApiKey': OZOW_API_KEY },
      timeout: 10000,
    });
    return response.data;
  } catch (err) {
    logger.error('Ozow status query failed', { err: err.message, transactionId });
    throw err;
  }
}

module.exports = { buildPaymentLink, verifyWebhook, getTransactionStatus };
