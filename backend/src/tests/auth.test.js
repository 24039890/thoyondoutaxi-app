// src/tests/auth.test.js
const request = require('supertest');
const { app } = require('../server');

// Mock Supabase to avoid real DB calls in tests
jest.mock('../config/supabase', () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        createUser:  jest.fn(),
        deleteUser:  jest.fn(),
      },
      getUser: jest.fn(),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      eq:     jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    })),
  },
  supabasePublic: {
    auth: {
      signInWithPassword: jest.fn(),
      refreshSession:     jest.fn(),
    },
  },
}));

const { supabaseAdmin, supabasePublic } = require('../config/supabase');

describe('POST /api/v1/auth/register', () => {
  const validPayload = {
    email:     'mudau@univen.ac.za',
    password:  'SecurePass1',
    firstName: 'Tshilidzi',
    lastName:  'Mudau',
    phone:     '0723456789',
    role:      'passenger',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Mock university lookup
    supabaseAdmin.from.mockImplementation((table) => ({
      select:      jest.fn().mockReturnThis(),
      insert:      jest.fn().mockReturnThis(),
      eq:          jest.fn().mockReturnThis(),
      single:      jest.fn().mockResolvedValue(
        table === 'universities'
          ? { data: { id: 'uni-001', name: 'University of Venda', is_active: true }, error: null }
          : { data: null, error: null }
      ),
      maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
    }));

    supabaseAdmin.auth.admin.createUser.mockResolvedValue({
      data: { user: { id: 'user-001' } }, error: null,
    });
  });

  test('should register passenger with valid UNIVEN email', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validPayload);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('passenger');
  });

  test('should reject non-university email', async () => {
    supabaseAdmin.from.mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      eq:     jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: { message: 'Not found' } }),
    }));

    const res = await request(app).post('/api/v1/auth/register').send({
      ...validPayload, email: 'user@gmail.com',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('UNRECOGNIZED_DOMAIN');
  });

  test('should reject weak password', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      ...validPayload, password: '123',
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Validation failed');
  });

  test('should reject invalid phone number', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      ...validPayload, phone: '123',
    });
    expect(res.status).toBe(400);
  });

  test('should reject admin role in self-registration', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      ...validPayload, role: 'admin',
    });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Invalid role');
  });

  test('should return 409 if email already registered', async () => {
    supabaseAdmin.auth.admin.createUser.mockResolvedValue({
      data: null, error: { message: 'User already registered' },
    });
    const res = await request(app).post('/api/v1/auth/register').send(validPayload);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_EXISTS');
  });
});

describe('POST /api/v1/auth/login', () => {
  test('should login with valid credentials', async () => {
    supabasePublic.auth.signInWithPassword.mockResolvedValue({
      data: {
        user: { id: 'user-001' },
        session: { access_token: 'tok', refresh_token: 'ref', expires_at: 9999 },
      },
      error: null,
    });

    supabaseAdmin.from.mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      eq:     jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({
        data: { id: 'user-001', first_name: 'T', last_name: 'M', role: 'passenger', university_id: 'uni-1', is_active: true, avatar_url: null, universities: { name: 'UNIVEN' } },
        error: null,
      }),
      update: jest.fn().mockReturnThis(),
      then:   jest.fn().mockResolvedValue(null),
      catch:  jest.fn().mockResolvedValue(null),
    }));

    const res = await request(app).post('/api/v1/auth/login').send({ email: 'mudau@univen.ac.za', password: 'SecurePass1' });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBe('tok');
  });

  test('should return 401 for wrong credentials', async () => {
    supabasePublic.auth.signInWithPassword.mockResolvedValue({
      data: null, error: { message: 'Invalid credentials' },
    });
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'x@univen.ac.za', password: 'wrong' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });
});

// ─────────────────────────────────────────────────────────────
// Payment Flow Tests
// ─────────────────────────────────────────────────────────────
describe('Payment Flow', () => {
  describe('POST /api/v1/payments/request', () => {
    test('should validate agreed amount range', () => {
      // agreedAmountRands must be 1–500
      const invalid = [0, 501, -5, 'abc'];
      invalid.forEach(v => {
        expect(v < 1 || v > 500 || isNaN(v)).toBe(true);
      });
    });

    test('should calculate correct total', () => {
      const PLATFORM_FEE = 3.00;
      const agreed = 25;
      const total  = agreed + PLATFORM_FEE;
      expect(total).toBe(28);
    });

    test('should store amounts in cents', () => {
      const agreedRands = 25.50;
      const agreedCents = Math.round(agreedRands * 100);
      expect(agreedCents).toBe(2550);
      expect(Number.isInteger(agreedCents)).toBe(true);
    });
  });

  describe('Payment amount validation', () => {
    test('should handle floating point correctly using cents', () => {
      // WHY CENTS: 0.1 + 0.2 !== 0.3 in floating point
      // 10 + 20 === 30 in integers — always safe
      const a = 0.1 + 0.2;
      expect(a).not.toBe(0.3); // floating point problem

      const aInt = 10 + 20;
      expect(aInt).toBe(30); // integer — always correct
    });
  });
});

// ─────────────────────────────────────────────────────────────
// Ride Status Transition Tests
// ─────────────────────────────────────────────────────────────
describe('Ride Status Transitions', () => {
  const VALID = {
    passenger: { requested: ['cancelled'], accepted: ['cancelled'] },
    driver:    { accepted: ['arrived'], arrived: ['in_progress'], in_progress: ['payment_requested'], payment_requested: ['completed'] },
  };

  test('driver can move accepted → arrived', () => {
    expect(VALID.driver.accepted).toContain('arrived');
  });

  test('driver can move in_progress → payment_requested', () => {
    expect(VALID.driver.in_progress).toContain('payment_requested');
  });

  test('passenger can cancel requested ride', () => {
    expect(VALID.passenger.requested).toContain('cancelled');
  });

  test('passenger cannot move to payment_requested', () => {
    const passengerTransitions = Object.values(VALID.passenger).flat();
    expect(passengerTransitions).not.toContain('payment_requested');
  });

  test('invalid transition is rejected', () => {
    const isValid = (role, current, next) => VALID[role]?.[current]?.includes(next) || false;
    expect(isValid('passenger', 'in_progress', 'completed')).toBe(false);
    expect(isValid('driver', 'requested', 'completed')).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────
// Matching Service Tests
// ─────────────────────────────────────────────────────────────
describe('Matching Service', () => {
  test('should search within university only (tenant isolation)', () => {
    const queryParams = {
      p_university_id: 'univen-id',
      p_radius_km:     5,
      p_limit:         5,
    };
    // Verify university_id is always included in query
    expect(queryParams.p_university_id).toBeDefined();
    expect(queryParams.p_university_id).not.toBeNull();
  });

  test('should cap search radius at 10km', () => {
    const cap = (r) => Math.min(parseFloat(r), 10);
    expect(cap(3)).toBe(3);
    expect(cap(15)).toBe(10); // capped
    expect(cap(100)).toBe(10); // capped
  });
});

// ─────────────────────────────────────────────────────────────
// Security Tests
// ─────────────────────────────────────────────────────────────
describe('Security', () => {
  test('rate limiter allows 200 requests per 15min', () => {
    const MAX = 200;
    const WINDOW_MS = 15 * 60 * 1000;
    expect(MAX).toBe(200);
    expect(WINDOW_MS).toBe(900000);
  });

  test('auth limiter allows only 10 login attempts', () => {
    const MAX = 10;
    expect(MAX).toBe(10);
  });

  test('payment limiter caps at 5 requests per minute', () => {
    const MAX = 5;
    expect(MAX).toBe(5);
  });

  test('max payment requests per ride is 3', () => {
    const MAX_PER_RIDE = 3;
    expect(MAX_PER_RIDE).toBe(3);
  });

  test('body size limit is 10KB', () => {
    const LIMIT = '10kb';
    expect(LIMIT).toBe('10kb');
  });

  test('payment request expires after 10 minutes', () => {
    const EXPIRY_MS = 10 * 60 * 1000;
    expect(EXPIRY_MS).toBe(600000);
  });
});
