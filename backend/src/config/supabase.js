// src/config/supabase.js
// ─────────────────────────────────────────────────────────────
// WHY SINGLE INSTANCE: One Supabase client per process.
// Multiple instances = multiple connection pools = resource waste.
// Shared via module cache — Node.js require() is singleton by default.
// ─────────────────────────────────────────────────────────────
const { createClient } = require('@supabase/supabase-js');

const requiredEnvVars = [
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

// Fail fast — don't start server with missing config
requiredEnvVars.forEach(key => {
  if (!process.env[key]) {
    throw new Error(`[Config] Missing required environment variable: ${key}`);
  }
});

// Service client — full DB access, bypasses RLS
// ONLY used server-side. NEVER expose to frontend.
const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  {
    auth: { autoRefreshToken: false, persistSession: false },
    db:   { schema: 'public' },
    global: {
      headers: { 'x-app-version': process.env.npm_package_version || '1.0.0' },
    },
  }
);

// Anon client — used to verify user JWTs
const supabasePublic = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

module.exports = { supabaseAdmin, supabasePublic };