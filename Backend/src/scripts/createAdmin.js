import readline from "readline/promises";
import { stdin as input, stdout as output } from "process";
import bcrypt from "bcryptjs";
import "../config/env.js";
import pool, { initDb } from "../config/db.js";
import {
  isStrongPassword,
  isValidEmail,
  normalizeEmail,
} from "../utils/validation.js";

async function createInitialAdmin() {
  const rl = readline.createInterface({ input, output });

  try {
    await initDb();

    const existing = await pool.query(
      "SELECT id, email FROM users WHERE role = 'ADMIN' LIMIT 1"
    );

    if (existing.rows.length > 0) {
      console.log(
        `An admin account already exists (${existing.rows[0].email}). Aborting.`
      );
      return;
    }

    const name =
      process.env.ADMIN_NAME || (await rl.question("Admin name: "));
    const email =
      process.env.ADMIN_EMAIL || (await rl.question("Admin email: "));
    const password =
      process.env.ADMIN_PASSWORD ||
      (await rl.question("Admin password (min 8 chars): "));

    if (!name.trim()) {
      throw new Error("Admin name is required.");
    }
    if (!isValidEmail(email)) {
      throw new Error("A valid admin email is required.");
    }
    if (!isStrongPassword(password)) {
      throw new Error("Password must be at least 8 characters long.");
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'ADMIN')
       RETURNING id, name, email, role, created_at`,
      [name.trim(), normalizeEmail(email), passwordHash]
    );

    console.log("Initial admin account created:", rows[0]);
  } finally {
    rl.close();
    await pool.end();
  }
}

createInitialAdmin().catch((err) => {
  console.error("Failed to create initial admin:", err.message);
  process.exit(1);
});
