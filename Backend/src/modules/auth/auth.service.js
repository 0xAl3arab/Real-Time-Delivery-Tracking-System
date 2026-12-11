import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../../config/db.js";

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
    const error = new Error("Invalid email or password");
    error.status = 401;
    throw error;
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    const error = new Error("Invalid email or password");
    error.status = 401;
    throw error;
  }

  if (!user.isActive) {
    const error = new Error("Account is deactivated");
    error.status = 403;
    throw error;
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
  );

  const { passwordHash: _, ...safeUser } = user;
  return { user: safeUser, token };
}
