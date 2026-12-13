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
            p.price AS "price", p.payment_method AS "paymentMethod", p.status, p.updated_at AS "updatedAt",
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
      "SELECT id, status, assigned_to, trip_id FROM packages WHERE id = $1 FOR UPDATE",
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

      if (pkg.trip_id) {
        const { rows: remaining } = await client.query(
          `SELECT id FROM packages WHERE trip_id = $1 AND status = 'IN_TRANSIT'`,
          [pkg.trip_id]
        );
        if (remaining.length === 0) {
          await client.query(
            `UPDATE trips
             SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP
             WHERE id = $1 AND status = 'ACTIVE'`,
            [pkg.trip_id]
          );
        }
      }
    }

    const { rows: updatedRows } = await client.query(
      `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
              p.customer_phone AS "customerPhone", p.address, p.city, p.status,
              p.price AS "price", p.updated_at AS "updatedAt"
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
            p.price AS "price"
     FROM delivery_attempts da
     JOIN packages p ON p.id = da.package_id
     WHERE da.driver_id = $1
     ORDER BY da.attempted_at DESC LIMIT 100`,
    [courierId]
  );
  return rows;
}

export async function getPackageByTrackingNumberOrId(courierId, packageId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city, p.lat AS "latitude",
            p.lng AS "longitude", p.description, p.weight_kg AS "weightKg",
            p.price AS "price", p.payment_method AS "paymentMethod", p.status,
            s.name AS "shopName", s.phone AS "shopPhone", s.address AS "shopAddress"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     WHERE p.id = $1 AND p.assigned_to = $2`,
    [packageId, courierId]
  );
  if (!rows[0]) return null;
  return rows[0];
}

export async function startCourierTrip(courierId) {
  const result = await withTransaction(async (client) => {
    const { rows: existingTrip } = await client.query(
      `SELECT id FROM trips WHERE courier_id = $1 AND status = 'ACTIVE' FOR UPDATE`,
      [courierId]
    );
    if (existingTrip[0]) {
      throw httpError(409, "You already have an active trip. Finish it before starting a new one.");
    }

    const { rows: pickedPackages } = await client.query(
      `SELECT id FROM packages
       WHERE assigned_to = $1 AND status = 'PICKED_UP'
       FOR UPDATE`,
      [courierId]
    );
    if (pickedPackages.length === 0) {
      throw httpError(409, "No picked-up packages to start a trip.");
    }

    const tripResult = await client.query(
      `INSERT INTO trips (courier_id, status)
       VALUES ($1, 'ACTIVE')
       RETURNING id, status, started_at AS "startedAt", ended_at AS "endedAt"`,
      [courierId]
    );
    const trip = tripResult.rows[0];

    const { rows: updatedPackages } = await client.query(
      `UPDATE packages
       SET status = 'IN_TRANSIT', trip_id = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = ANY($2::int[])
       RETURNING id, tracking_number AS "trackingNumber", customer_name AS "customerName",
                 customer_phone AS "customerPhone", address, city, status,
                 price AS "price", payment_method AS "paymentMethod",
                 updated_at AS "updatedAt"`,
      [trip.id, pickedPackages.map((pkg) => pkg.id)]
    );

    return { trip, packages: updatedPackages };
  });

  for (const pkg of result.packages) {
    publishPackageStatus(pkg.trackingNumber, pkg.status, pkg.updatedAt);
  }
  return result;
}

export async function getCourierActiveTrip(courierId) {
  const { rows } = await pool.query(
    `SELECT t.id, t.status, t.started_at AS "startedAt", t.ended_at AS "endedAt",
            u.id AS "courierId", u.name AS "courierName"
     FROM trips t
     JOIN users u ON t.courier_id = u.id
     WHERE t.courier_id = $1 AND t.status = 'ACTIVE'`,
    [courierId]
  );
  if (!rows[0]) return null;

  // Get packages in this trip
  const { rows: packages } = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city, p.status,
            p.price AS "price", p.payment_method AS "paymentMethod"
     FROM packages p
     WHERE p.trip_id = $1 AND p.status = 'IN_TRANSIT'`,
    [rows[0].id]
  );

  return { ...rows[0], packages };
}

export async function endCourierTrip(courierId) {
  const trip = await withTransaction(async (client) => {
    const { rows: active } = await client.query(
      `SELECT id FROM trips WHERE courier_id = $1 AND status = 'ACTIVE' FOR UPDATE`,
      [courierId]
    );
    if (!active[0]) throw httpError(409, "No active trip");

    const { rows: transitPackages } = await client.query(
      `SELECT id FROM packages WHERE trip_id = $1 AND status = 'IN_TRANSIT'`,
      [active[0].id]
    );
    if (transitPackages.length > 0) {
      throw httpError(
        409,
        "Cannot end trip: there are still packages in transit. Deliver or fail them first."
      );
    }

    const { rows } = await client.query(
      `UPDATE trips
       SET status = 'ENDED', ended_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, status, started_at AS "startedAt", ended_at AS "endedAt"`,
      [active[0].id]
    );
    return rows[0];
  });

  return { trip };
}

async function findAssignedPackageId(courierId, trackingNumber) {
  const normalized = String(trackingNumber || "").trim();
  const { rows } = await pool.query(
    `SELECT id FROM packages WHERE tracking_number = $1 AND assigned_to = $2`,
    [normalized, courierId]
  );
  if (!rows[0]) throw httpError(404, "Package not found or not assigned to you");
  return rows[0].id;
}

async function latestDeliveryAttempt(packageId) {
  const { rows } = await pool.query(
    `SELECT id, result, failure_reason AS "failureReason", attempted_at AS "attemptedAt"
     FROM delivery_attempts
     WHERE package_id = $1
     ORDER BY attempted_at DESC
     LIMIT 1`,
    [packageId]
  );
  return rows[0] || null;
}

export async function confirmDelivered(courierId, trackingNumber) {
  const packageId = await findAssignedPackageId(courierId, trackingNumber);
  const pkg = await updatePackageStatus(courierId, packageId, {
    status: "DELIVERED",
    failureReason: null,
  });
  return { package: pkg, deliveryAttempt: await latestDeliveryAttempt(packageId) };
}

export async function reportFailed(courierId, trackingNumber, reason) {
  const packageId = await findAssignedPackageId(courierId, trackingNumber);
  const pkg = await updatePackageStatus(courierId, packageId, {
    status: "FAILED",
    failureReason: reason,
  });
  return { package: pkg, deliveryAttempt: await latestDeliveryAttempt(packageId) };
}
