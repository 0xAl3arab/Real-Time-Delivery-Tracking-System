CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE,
  phone VARCHAR(30) UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'DELIVERY')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT users_contact_required CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS delivery_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  max_weight_kg NUMERIC(8, 2),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  last_location_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE delivery_profiles ALTER COLUMN max_weight_kg DROP NOT NULL;
ALTER TABLE delivery_profiles ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE delivery_profiles ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
ALTER TABLE delivery_profiles ADD COLUMN IF NOT EXISTS last_location_at TIMESTAMP WITH TIME ZONE;

CREATE TABLE IF NOT EXISTS shops (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) UNIQUE NOT NULL,
  phone VARCHAR(30) NOT NULL,
  address TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE shops ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS trips (
  id SERIAL PRIMARY KEY,
  courier_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'ENDED')),
  started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TIMESTAMP WITH TIME ZONE
);

ALTER TABLE trips DROP CONSTRAINT IF EXISTS trips_status_check;
ALTER TABLE trips ADD CONSTRAINT trips_status_check CHECK (status IN ('PLANNED', 'ACTIVE', 'ENDED'));
ALTER TABLE trips ALTER COLUMN status SET DEFAULT 'PLANNED';

CREATE TABLE IF NOT EXISTS packages (
  id SERIAL PRIMARY KEY,
  tracking_number VARCHAR(50) UNIQUE NOT NULL,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE RESTRICT,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(30) NOT NULL,
  address TEXT NOT NULL,
  city VARCHAR(100) NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  description TEXT,
  weight_kg NUMERIC(8, 2) NOT NULL CHECK (weight_kg > 0),
  price NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  payment_method VARCHAR(20) NOT NULL DEFAULT 'COD' CHECK (payment_method IN ('COD')),
  status VARCHAR(30) NOT NULL DEFAULT 'RECEIVED',
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Existing databases may have been created before package pricing was added.
ALTER TABLE packages ADD COLUMN IF NOT EXISTS price NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (price >= 0);
ALTER TABLE packages ADD COLUMN IF NOT EXISTS product_price NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (product_price >= 0);
ALTER TABLE packages ADD COLUMN IF NOT EXISTS amount_to_collect NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (amount_to_collect >= 0);
CREATE TABLE IF NOT EXISTS app_schema_migrations (
  version VARCHAR(100) PRIMARY KEY,
  applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM app_schema_migrations WHERE version = '20261214_package_amount_columns'
  ) THEN
    UPDATE packages
    SET product_price = price, amount_to_collect = price
    WHERE price > 0 AND product_price = 0 AND amount_to_collect = 0;
    UPDATE packages SET price = amount_to_collect WHERE amount_to_collect > 0 AND price = 0;
    INSERT INTO app_schema_migrations (version) VALUES ('20261214_package_amount_columns');
  END IF;
END $$;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS stop_order INTEGER;

-- Preserve deliveries that were already in transit before runs became required.
INSERT INTO trips (courier_id, status)
SELECT DISTINCT p.assigned_to, 'ACTIVE'
FROM packages p
WHERE p.status = 'IN_TRANSIT' AND p.assigned_to IS NOT NULL AND p.trip_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM trips t WHERE t.courier_id = p.assigned_to AND t.status IN ('PLANNED', 'ACTIVE')
  );

UPDATE packages p
SET trip_id = t.id
FROM trips t
WHERE p.status = 'IN_TRANSIT' AND p.assigned_to = t.courier_id
  AND p.trip_id IS NULL AND t.status = 'ACTIVE';

WITH ordered_legacy_stops AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY trip_id ORDER BY updated_at, id)::int AS stop_order
  FROM packages
  WHERE status = 'IN_TRANSIT' AND trip_id IS NOT NULL AND stop_order IS NULL
)
UPDATE packages p SET stop_order = ordered_legacy_stops.stop_order
FROM ordered_legacy_stops WHERE p.id = ordered_legacy_stops.id;

CREATE TABLE IF NOT EXISTS delivery_attempts (
  id SERIAL PRIMARY KEY,
  package_id INTEGER NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  result VARCHAR(30) NOT NULL CHECK (result IN ('DELIVERED', 'FAILED')),
  failure_reason TEXT,
  attempted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
