const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://delivery_admin:delivery123@localhost:5432/delivery_db?schema=public';

const pool = new Pool({ connectionString: DATABASE_URL });

async function applySchema() {
  try {
    console.log('Checking existing tables...');
    const { rows } = await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    console.log('Existing tables:', rows.map(r => r.table_name));

    // Create all tables from schema.sql
    console.log('\nCreating users table...');
    await pool.query(`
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
      )
    `);
    console.log('✓ users table created/verified');

    console.log('Creating delivery_profiles table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS delivery_profiles (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        max_weight_kg NUMERIC(8, 2),
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        last_location_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✓ delivery_profiles table created/verified');

    console.log('Creating shops table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS shops (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) UNIQUE NOT NULL,
        phone VARCHAR(30) NOT NULL,
        address TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✓ shops table created/verified');

    console.log('Creating trips table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS trips (
        id SERIAL PRIMARY KEY,
        courier_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ENDED')),
        started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        ended_at TIMESTAMP WITH TIME ZONE
      )
    `);
    console.log('✓ trips table created/verified');

    console.log('Creating packages table...');
    await pool.query(`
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
      )
    `);
    console.log('✓ packages table created/verified');

    console.log('Creating delivery_attempts table...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS delivery_attempts (
        id SERIAL PRIMARY KEY,
        package_id INTEGER NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
        driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        result VARCHAR(30) NOT NULL CHECK (result IN ('DELIVERED', 'FAILED')),
        failure_reason TEXT,
        attempted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('✓ delivery_attempts table created/verified');

    // Add any missing columns (safe with IF NOT EXISTS)
    console.log('\nVerifying additional columns...');

    // Ensure delivery_profiles has location columns
    await pool.query(`ALTER TABLE delivery_profiles ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`);
    await pool.query(`ALTER TABLE delivery_profiles ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`);
    await pool.query(`ALTER TABLE delivery_profiles ADD COLUMN IF NOT EXISTS last_location_at TIMESTAMP WITH TIME ZONE`);
    console.log('✓ delivery_profiles location columns verified');

    // Ensure packages has trip_id
    await pool.query(`ALTER TABLE packages ADD COLUMN IF NOT EXISTS trip_id INTEGER REFERENCES trips(id) ON DELETE SET NULL`);
    console.log('✓ packages trip_id column verified');

    // Ensure price column exists with correct type
    await pool.query(`ALTER TABLE packages ADD COLUMN IF NOT EXISTS price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0)`);
    console.log('✓ packages price column verified');

    // Verify final schema
    const { rows: final } = await pool.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name IN ('users', 'delivery_profiles', 'shops', 'trips', 'packages', 'delivery_attempts')
      ORDER BY table_name, ordinal_position
    `);
    console.log('\nFinal schema verification:');
    final.forEach(r => console.log(`  ${r.table_name}.${r.column_name}`));

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await pool.end();
  }
}

applySchema();