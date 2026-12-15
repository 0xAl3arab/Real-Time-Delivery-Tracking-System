import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../../config/db.js";
import { httpError } from "../../utils/validation.js";

export async function loginWithCredentials({ email, password }) {
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone,
            u.password_hash AS "passwordHash",
            u.role,
            u.created_at AS "createdAt",
            COALESCE(dp.is_active, TRUE) AS "isActive"
     FROM users u
     LEFT JOIN delivery_profiles dp ON dp.user_id = u.id
     WHERE u.email = $1`,
    [email]
  );

  const user = rows[0];
  if (!user) {
    throw httpError(401, "Invalid email or password");
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw httpError(401, "Invalid email or password");
  }

  if (!user.isActive) {
    throw httpError(403, "Account is deactivated");
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
  );

  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt,
    isActive: user.isActive,
  };
  return { user: safeUser, token };
}
