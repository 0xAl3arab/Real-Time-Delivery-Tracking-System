import jwt from "jsonwebtoken";
import pool from "../config/db.js";

function extractToken(req) {
  if (req.cookies?.token) {
    return req.cookies.token;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }

  return null;
}

export async function requireAuth(req, res, next) {
  const token = extractToken(req);

  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role,
              u.created_at AS "createdAt",
              COALESCE(dp.is_active, TRUE) AS "isActive"
       FROM users u
       LEFT JOIN delivery_profiles dp ON dp.user_id = u.id
       WHERE u.id = $1`,
      [payload.id]
    );

    const user = rows[0];
    if (!user || !user.isActive) {
      return res.status(401).json({ error: "Invalid or inactive account" });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Access denied" });
    }

    next();
  };
}
