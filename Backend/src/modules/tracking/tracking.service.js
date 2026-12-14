import pool from "../../config/db.js";
import { httpError } from "../../utils/validation.js";

export async function getPublicTracking(trackingNumber) {
  const normalized = trackingNumber.trim().toUpperCase();
  const { rows } = await pool.query(
    `SELECT p.tracking_number AS "trackingNumber", p.status, p.city,
            p.lat AS "destinationLatitude", p.lng AS "destinationLongitude",
            p.created_at AS "createdAt", p.updated_at AS "updatedAt",
            s.name AS "shopName",
            dp.latitude AS "courierLatitude", dp.longitude AS "courierLongitude",
            dp.last_location_at AS "courierLocationAt"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     LEFT JOIN delivery_profiles dp ON dp.user_id = p.assigned_to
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
    destination: pkg.destinationLatitude !== null && pkg.destinationLongitude !== null
      ? { latitude: pkg.destinationLatitude, longitude: pkg.destinationLongitude }
      : null,
    courierLocation: pkg.status === "IN_TRANSIT"
      && pkg.courierLatitude !== null && pkg.courierLongitude !== null
      && pkg.courierLocationAt
      && Date.now() - new Date(pkg.courierLocationAt).getTime() <= 2 * 60 * 1000
      ? {
          latitude: pkg.courierLatitude,
          longitude: pkg.courierLongitude,
          lastLocationAt: pkg.courierLocationAt,
          isLive: true,
        }
      : null,
    lastCourierLocation: pkg.courierLatitude !== null && pkg.courierLongitude !== null
      ? {
          latitude: pkg.courierLatitude,
          longitude: pkg.courierLongitude,
          lastLocationAt: pkg.courierLocationAt,
        }
      : null,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
    attempts: attempts.map((attempt) => ({
      result: attempt.result,
      failureReason: attempt.failureReason,
      attemptedAt: attempt.attemptedAt,
    })),
  };
}
