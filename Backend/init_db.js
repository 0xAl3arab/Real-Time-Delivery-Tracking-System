import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const host = process.env.DB_HOST || process.env.POSTGRES_HOST || "127.0.0.1";
const port = Number(process.env.DB_PORT || process.env.POSTGRES_PORT || 5432);
const database = process.env.DB_NAME || process.env.POSTGRES_DB;
const user = process.env.DB_USER || process.env.POSTGRES_USER;
const password = process.env.DB_PASSWORD || process.env.POSTGRES_PASSWORD;

if (!database || !user || password === undefined || password === "") {
  console.error("Missing DB_NAME, DB_USER, or DB_PASSWORD in the project .env");
  process.exit(1);
}

function quoteIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

async function ensureDatabase() {
  const adminPool = new pg.Pool({
    host,
    port,
    user,
    password,
    database: "postgres",
  });

  try {
    const existing = await adminPool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [database]
    );
    if (existing.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE ${quoteIdent(database)}`);
      console.log(`Created database ${database}`);
    } else {
      console.log(`Database ${database} already exists`);
    }
  } finally {
    await adminPool.end();
  }
}

async function applySchema() {
  const pool = new pg.Pool({ host, port, user, password, database });
  try {
    const schemaPath = path.resolve(__dirname, "src/db/schema.sql");
    const schemaSql = fs.readFileSync(schemaPath, "utf8");
    await pool.query(schemaSql);

    const { rows } = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
    console.log("Tables:", rows.map((row) => row.table_name).join(", "));
  } finally {
    await pool.end();
  }
}

try {
  await ensureDatabase();
  await applySchema();
  console.log("Schema applied");
} catch (err) {
  if (err.code === "28P01" || err.code === "28000") {
    console.error(
      `Cannot connect as ${user}@${host}:${port}. Create that role in PostgreSQL first, or point DB_USER and DB_PASSWORD at an existing login.`
    );
  } else if (err.code === "3D000") {
    console.error(
      `Database ${database} does not exist, and ${user} cannot connect to the postgres database to create it.`
    );
  } else if (err.code === "ECONNREFUSED") {
    console.error(`PostgreSQL is not accepting connections on ${host}:${port}.`);
  } else {
    console.error(err.message);
  }
  process.exit(1);
}
