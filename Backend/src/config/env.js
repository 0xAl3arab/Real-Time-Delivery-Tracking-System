import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

// Support the Docker/PostgreSQL variable names and the existing backend names.
process.env.DB_HOST ||= process.env.POSTGRES_HOST;
process.env.DB_PORT ||= process.env.POSTGRES_PORT;
process.env.DB_NAME ||= process.env.POSTGRES_DB;
process.env.DB_USER ||= process.env.POSTGRES_USER;
process.env.DB_PASSWORD ||= process.env.POSTGRES_PASSWORD;

const requiredVars = [
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "JWT_SECRET",
];

for (const key of requiredVars) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `postgresql://${encodeURIComponent(process.env.DB_USER)}:${encodeURIComponent(process.env.DB_PASSWORD)}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}?schema=public`;
}
