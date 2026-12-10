import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { isValidEmail, normalizeEmail } from "../utils/validation.js";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 24 * 60 * 60 * 1000,
};

export async function login(req, res) {
  const { email, password } = req.body || {};

  if (!isValidEmail(email) || typeof password !== "string" || !password) {
    return res.status(400).json({ error: "Valid email and password are required" });
  }

  const normalizedEmail = normalizeEmail(email);

  const { rows } = await pool.query(
    `SELECT id, name, email, phone, password_hash, role, is_active, created_at
     FROM users
     WHERE email = $1`,
    [normalizedEmail]
  );

  const user = rows[0];
  if (!user) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const passwordMatches = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatches) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  if (!user.is_active) {
    return res.status(403).json({ error: "Account is deactivated" });
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
  );

  res.cookie("token", token, COOKIE_OPTIONS);

  const { password_hash: _, ...safeUser } = user;
  res.json({ user: safeUser });
}

export function logout(req, res) {
  res.clearCookie("token", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  res.json({ message: "Logged out successfully" });
}

export function getMe(req, res) {
  res.json({ user: req.user });
}
