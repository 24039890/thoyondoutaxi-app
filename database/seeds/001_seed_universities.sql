-- ============================================================
-- SEED: Universities
-- Run AFTER migrations. Seeds initial university data.
-- ============================================================

INSERT INTO universities (
  name, short_name, email_domain, city, province,
  latitude, longitude, is_active,
  base_fare, price_per_km, platform_fee, min_fare, currency
) VALUES
(
  'University of Venda', 'UNIVEN', '@univen.ac.za',
  'Thohoyandou', 'Limpopo',
  -22.9906, 30.4546, true,
  8.00, 4.50, 3.00, 12.00, 'ZAR'
)
ON CONFLICT (short_name) DO UPDATE SET
  is_active   = EXCLUDED.is_active,
  updated_at  = now();

-- Future universities (uncomment to activate):
-- INSERT INTO universities (name, short_name, email_domain, city, province, latitude, longitude, is_active)
-- VALUES ('University of Limpopo', 'UL', '@ul.ac.za', 'Polokwane', 'Limpopo', -23.8788, 29.7327, false);

-- INSERT INTO universities (name, short_name, email_domain, city, province, latitude, longitude, is_active)
-- VALUES ('University of Cape Town', 'UCT', '@uct.ac.za', 'Cape Town', 'Western Cape', -33.9575, 18.4612, false);

-- INSERT INTO universities (name, short_name, email_domain, city, province, latitude, longitude, is_active)
-- VALUES ('Tshwane University of Technology', 'TUT', '@tut.ac.za', 'Pretoria', 'Gauteng', -25.7461, 28.1876, false);
