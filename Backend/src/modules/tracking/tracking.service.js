import pool from "../../config/db.js";
import { httpError } from "../../utils/validation.js";

export async function getPublicTracking(trackingNumber) {
  const normalized = trackingNumber.trim().toUpperCase();
  const { rows } = await pool.query(
    `SELECT p.tracking_number AS "trackingNumber", p.status, p.city,
            p.created_at AS "createdAt", p.updated_at AS "updatedAt",
            s.name AS "shopName"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     WHERE p.tracking_number = $1`,
    [normalized]
  );

  if (!rows[0]) throw httpError(404, "Package not found");

  const pkg = rows[0];
  const { rows: attempts } = await pool.query(
    `SELECT result, failure_reason AS "failureReason", attempted_at AS "attemptedAt"
     FROM delivery_attempts
     WHERE package_id = (SELECT id FROM packages WHERE tracking_number = $1)
     ORDER BY attempted_at DESC`,
    [normalized]
  );

  return {
    trackingNumber: pkg.trackingNumber,
    status: pkg.status,
    city: pkg.city,
    shopName: pkg.shopName,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
    attempts: attempts.map((attempt) => ({
      result: attempt.result,
      failureReason: attempt.failureReason,
      attemptedAt: attempt.attemptedAt,
    })),
  };
}
