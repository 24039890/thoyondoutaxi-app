// diagnose.js
// ─────────────────────────────────────────────────────────────
// Run this INSTEAD of npm run dev to find exactly where startup hangs.
// Place this file in:  CampusRide\backend\diagnose.js
// Then run:            node diagnose.js
// ─────────────────────────────────────────────────────────────
require('dotenv').config();

console.log('\n========= CAMPUSRIDE STARTUP DIAGNOSTICS =========\n');

// ── STEP 1: Check .env values loaded ─────────────────────────
console.log('STEP 1 — Checking .env variables...');
const required = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_KEY',
  'SUPABASE_ANON_KEY',
  'JWT_SECRET',
  'PAYFAST_MERCHANT_ID',
  'PAYFAST_MERCHANT_KEY',
  'OZOW_SITE_CODE',
  'OZOW_PRIVATE_KEY',
  'OZOW_API_KEY',
  'APP_BASE_URL',
];

let envOk = true;
required.forEach(key => {
  const val = process.env[key];
  if (!val) {
    console.log(`  ❌ MISSING: ${key}`);
    envOk = false;
  } else {
    // Only show first 12 chars so secrets are not exposed in terminal
    const preview = val.length > 12 ? val.substring(0, 12) + '...' : val;
    console.log(`  ✅ OK: ${key} = ${preview}`);
  }
});

if (!envOk) {
  console.log('\n❌ Fix the missing .env variables above, then run again.\n');
  process.exit(1);
}

console.log('\nAll required .env variables found.\n');

// ── STEP 2: Test Supabase connection ─────────────────────────
console.log('STEP 2 — Testing Supabase connection...');
console.log('  Connecting to:', process.env.SUPABASE_URL);

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

// Try a simple query — if this hangs, URL or key is wrong
const timeout = setTimeout(() => {
  console.log('\n  ❌ TIMEOUT — Supabase is not responding after 10 seconds.');
  console.log('  Possible causes:');
  console.log('    1. SUPABASE_URL is wrong — check it in Supabase → Settings → API');
  console.log('    2. SUPABASE_SERVICE_KEY is wrong or has extra spaces');
  console.log('    3. Your internet connection is down');
  console.log('    4. The Supabase project is paused (free tier pauses after 1 week inactive)');
  console.log('\n  Fix: Go to supabase.com → open your project → check it is not paused.\n');
  process.exit(1);
}, 10000);

supabase
  .from('universities')
  .select('id, name')
  .limit(1)
  .then(({ data, error }) => {
    clearTimeout(timeout);
    if (error) {
      console.log('\n  ❌ SUPABASE QUERY FAILED:', error.message);
      console.log('  Possible causes:');
      console.log('    1. SERVICE_KEY is the anon key instead of service_role key');
      console.log('    2. The universities table does not exist (run 001_schema.sql)');
      console.log('    3. Row Level Security is blocking access');
      process.exit(1);
    }
    console.log('  ✅ Supabase connected successfully!');
    if (data && data.length > 0) {
      console.log('  ✅ Universities table has data:', data[0].name);
    } else {
      console.log('  ⚠️  Universities table is empty — run 001_seed_universities.sql');
    }
    step3();
  })
  .catch(err => {
    clearTimeout(timeout);
    console.log('\n  ❌ SUPABASE CONNECTION ERROR:', err.message);
    process.exit(1);
  });

// ── STEP 3: Test auth module ──────────────────────────────────
function step3() {
  console.log('\nSTEP 3 — Testing auth module...');
  try {
    require('./src/controllers/authController');
    console.log('  ✅ authController loaded OK');
  } catch (err) {
    console.log('  ❌ authController failed to load:', err.message);
    process.exit(1);
  }

  // ── STEP 4: Test payment modules ───────────────────────────
  console.log('\nSTEP 4 — Testing payment modules...');
  try {
    require('./src/services/payfastService');
    console.log('  ✅ payfastService loaded OK');
  } catch (err) {
    console.log('  ❌ payfastService failed:', err.message);
  }
  try {
    require('./src/services/ozowService');
    console.log('  ✅ ozowService loaded OK');
  } catch (err) {
    console.log('  ❌ ozowService failed:', err.message);
  }
  try {
    require('./src/services/payoutService');
    console.log('  ✅ payoutService loaded OK');
  } catch (err) {
    console.log('  ❌ payoutService failed:', err.message);
  }

  // ── STEP 5: Test socket module ─────────────────────────────
  console.log('\nSTEP 5 — Testing socket module...');
  try {
    require('./src/sockets/rideSocket');
    console.log('  ✅ rideSocket loaded OK');
  } catch (err) {
    console.log('  ❌ rideSocket failed:', err.message);
  }

  // ── ALL DONE ───────────────────────────────────────────────
  console.log('\n========= DIAGNOSTICS COMPLETE =========');
  console.log('\n✅ Everything looks good — run  npm run dev  to start the server.');
  console.log('   If server still hangs, paste the full terminal output for help.\n');
  process.exit(0);
}