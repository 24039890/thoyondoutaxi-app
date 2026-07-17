-- ============================================================
-- MIGRATION 003 — PayFast + Ozow Payment Columns
-- Run this AFTER 001_schema.sql and 002_indexes_rls.sql
-- ============================================================

-- Add payment processor fields to payment_requests
ALTER TABLE payment_requests
  ADD COLUMN IF NOT EXISTS payment_method_type  TEXT,   -- 'payfast' | 'ozow'
  ADD COLUMN IF NOT EXISTS processor_ref        TEXT,   -- PayFast pf_payment_id or Ozow TransactionId
  ADD COLUMN IF NOT EXISTS payfast_merchant_ref TEXT,   -- m_payment_id returned by PayFast
  ADD COLUMN IF NOT EXISTS ozow_transaction_id  TEXT;   -- TransactionId from Ozow

-- Add payout method fields to driver_payouts
ALTER TABLE driver_payouts
  ADD COLUMN IF NOT EXISTS payout_method     TEXT DEFAULT 'manual_eft', -- 'ozow_instant' | 'manual_eft'
  ADD COLUMN IF NOT EXISTS ozow_payout_id    TEXT;                       -- Ozow PayOut transaction ID

-- Add constraint: payment_method_type must be valid
ALTER TABLE payment_requests
  DROP CONSTRAINT IF EXISTS payment_method_type_check;
ALTER TABLE payment_requests
  ADD CONSTRAINT payment_method_type_check
  CHECK (payment_method_type IN ('payfast', 'ozow', NULL));

-- Index for looking up by processor reference
CREATE INDEX IF NOT EXISTS idx_payments_processor_ref ON payment_requests(processor_ref)
  WHERE processor_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_payfast_ref ON payment_requests(payfast_merchant_ref)
  WHERE payfast_merchant_ref IS NOT NULL;

-- Index for pending batch payouts (admin dashboard query)
CREATE INDEX IF NOT EXISTS idx_payouts_pending_batch ON driver_payouts(initiated_at DESC)
  WHERE status = 'pending_batch';

-- Function: increment driver earnings atomically
-- Called by payoutService after each confirmed payment
CREATE OR REPLACE FUNCTION increment_driver_earnings(
  p_driver_id    UUID,
  p_amount_cents INT
)
RETURNS VOID AS $$
BEGIN
  UPDATE driver_profiles
  SET
    total_earnings = total_earnings + (p_amount_cents::DECIMAL / 100),
    total_rides    = total_rides + 1
  WHERE user_id = p_driver_id;
END;
$$ LANGUAGE plpgsql;

-- View: admin can see pending batch payouts with driver bank details
CREATE OR REPLACE VIEW pending_batch_payouts AS
  SELECT
    dp.id,
    dp.driver_id,
    dp.amount_cents,
    dp.amount_cents::DECIMAL / 100 AS amount_rands,
    dp.bank_name,
    dp.bank_account_last4,
    dp.initiated_at,
    dp.payout_method,
    pr.reference            AS payment_reference,
    u.first_name,
    u.last_name,
    u.email,
    drp.bank_account_number,  -- full account for EFT
    drp.bank_account_type,
    drp.bank_holder_name
  FROM driver_payouts dp
  JOIN payment_requests pr ON dp.payment_request_id = pr.id
  JOIN users u             ON dp.driver_id = u.id
  JOIN driver_profiles drp ON dp.driver_id = drp.user_id
  WHERE dp.status = 'pending_batch'
  ORDER BY dp.initiated_at ASC;
