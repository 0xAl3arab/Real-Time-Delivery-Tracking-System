import pool, { withTransaction } from "../../config/db.js";
import { httpError } from "../../utils/validation.js";
import { publishCourierLocation, publishPackageStatus } from "../../realtime.js";

const ACTIVE_STATUSES = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"];

const TRANSITIONS = {
  ASSIGNED: new Set(["PICKED_UP", "IN_TRANSIT", "FAILED"]),
  PICKED_UP: new Set(["IN_TRANSIT", "DELIVERED", "FAILED"]),
  IN_TRANSIT: new Set(["DELIVERED", "FAILED"]),
};

export async function listCourierPackages(courierId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city, p.lat AS "latitude",
            p.lng AS "longitude", p.description, p.weight_kg AS "weightKg",
            p.product_price AS "productPrice", p.payment_method AS "paymentMethod",
            p.amount_to_collect AS "amountToCollect", p.status, p.updated_at AS "updatedAt",
            s.name AS "shopName", s.phone AS "shopPhone", s.address AS "shopAddress"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     WHERE p.assigned_to = $1 AND p.status = ANY($2::text[])
     ORDER BY CASE p.status WHEN 'ASSIGNED' THEN 1 WHEN 'PICKED_UP' THEN 2 ELSE 3 END,
              p.updated_at DESC`,
    [courierId, ACTIVE_STATUSES]
  );
  return rows;
}

export async function updatePackageStatus(courierId, packageId, input) {
  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      "SELECT id, status, assigned_to FROM packages WHERE id = $1 FOR UPDATE",
      [packageId]
    );
    const pkg = rows[0];
    if (!pkg) throw httpError(404, "Package not found");
    if (pkg.assigned_to !== courierId) throw httpError(403, "This package is not assigned to you");

    const allowed = TRANSITIONS[pkg.status];
    if (!allowed || !allowed.has(input.status)) {
      throw httpError(409, `Cannot change status from ${pkg.status} to ${input.status}`);
    }

    await client.query(
      "UPDATE packages SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
      [input.status, packageId]
    );

    if (input.status === "DELIVERED" || input.status === "FAILED") {
      await client.query(
        `INSERT INTO delivery_attempts (package_id, driver_id, result, failure_reason)
         VALUES ($1, $2, $3, $4)`,
        [packageId, courierId, input.status, input.failureReason]
      );
    }

    const { rows: updatedRows } = await client.query(
      `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
              p.customer_phone AS "customerPhone", p.address, p.city, p.status,
              p.amount_to_collect AS "amountToCollect", p.updated_at AS "updatedAt"
       FROM packages p WHERE p.id = $1`,
      [packageId]
    );
    return updatedRows[0];
  });

  publishPackageStatus(updated.trackingNumber, updated.status, updated.updatedAt);
  return updated;
}

export async function updateCourierLocation(courierId, { latitude, longitude }) {
  const { rows } = await pool.query(
    `UPDATE delivery_profiles
     SET latitude = $1, longitude = $2, last_location_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = $3
     RETURNING latitude, longitude, last_location_at AS "lastLocationAt"`,
    [latitude, longitude, courierId]
  );
  if (!rows[0]) throw httpError(404, "Courier profile not found");

  const { rows: packages } = await pool.query(
    `SELECT tracking_number AS "trackingNumber" FROM packages
     WHERE assigned_to = $1 AND status = ANY($2::text[])`,
    [courierId, ACTIVE_STATUSES]
  );
  publishCourierLocation(
    packages.map((pkg) => pkg.trackingNumber),
    {
      latitude: rows[0].latitude,
      longitude: rows[0].longitude,
      lastLocationAt: rows[0].lastLocationAt,
    }
  );

  return rows[0];
}

export async function listCourierHistory(courierId) {
  const { rows } = await pool.query(
    `SELECT da.id, da.result, da.failure_reason AS "failureReason", da.attempted_at AS "attemptedAt",
            p.id AS "packageId", p.tracking_number AS "trackingNumber",
            p.customer_name AS "customerName", p.address, p.city,
            p.amount_to_collect AS "amountToCollect"
     FROM delivery_attempts da
     JOIN packages p ON p.id = da.package_id
     WHERE da.driver_id = $1
     ORDER BY da.attempted_at DESC LIMIT 100`,
    [courierId]
  );
  return rows;
}
