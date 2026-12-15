import pool from "../../config/db.js";
import { httpError } from "../../utils/validation.js";

function getDestination(pkg) {
  if (pkg.destinationLatitude === null || pkg.destinationLongitude === null) {
    return null;
  }

  return {
    latitude: pkg.destinationLatitude,
    longitude: pkg.destinationLongitude,
  };
}

function getCourierLocation(pkg) {
  if (pkg.status !== "IN_TRANSIT") return null;
  if (pkg.courierLatitude === null || pkg.courierLongitude === null) return null;

  return {
    latitude: pkg.courierLatitude,
    longitude: pkg.courierLongitude,
    lastLocationAt: pkg.courierLocationAt,
  };
}

export async function getPublicTracking(trackingNumber) {
  const normalized = trackingNumber.trim().toUpperCase();
  const { rows } = await pool.query(
    `SELECT p.tracking_number AS "trackingNumber", p.status, p.city,
            (p.assigned_to IS NOT NULL) AS "courierAssigned",
            p.lat AS "destinationLatitude", p.lng AS "destinationLongitude",
            p.created_at AS "createdAt", p.updated_at AS "updatedAt",
            s.name AS "shopName",
            courier.name AS "courierName", courier.phone AS "courierPhone",
            dp.latitude AS "courierLatitude", dp.longitude AS "courierLongitude",
            dp.last_location_at AS "courierLocationAt"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     LEFT JOIN users courier ON courier.id = p.assigned_to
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
    courierAssigned: pkg.courierAssigned,
    shopName: pkg.shopName,
    courierName: pkg.courierName,
    courierPhone: pkg.courierPhone,
    destination: getDestination(pkg),
    courierLocation: getCourierLocation(pkg),
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
    attempts: attempts.map((attempt) => ({
      result: attempt.result,
      failureReason: attempt.failureReason,
      attemptedAt: attempt.attemptedAt,
    })),
  };
}
