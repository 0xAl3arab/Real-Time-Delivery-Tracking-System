const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://delivery_admin:delivery123@localhost:5432/delivery_db?schema=public'
});

pool.query(
  "SELECT column_name FROM information_schema.columns WHERE table_name = 'packages' ORDER BY ordinal_position",
  (err, res) => {
    if (err) {
      console.error('Query error:', err);
      pool.end();
      return;
    }
    console.log('Existing columns:', res.rows.map(r => r.column_name));

    // Check if price column exists
    const hasPrice = res.rows.some(c => c.column_name === 'price');
    if (hasPrice) {
      console.log('price column already exists');
    } else {
      console.log('Adding price column...');
      pool.query(
        "ALTER TABLE packages ADD COLUMN IF NOT EXISTS price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0)",
        (err2, res2) => {
          console.log('Alter result:', err2 || res2);
          pool.end();
        }
      );
    }
  }
);