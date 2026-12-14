import pool, { withTransaction } from "../../config/db.js";
import { httpError } from "../../utils/validation.js";
import { publishCourierLocation, publishPackageStatus } from "../../realtime.js";

const ACTIVE_STATUSES = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"];

const TRANSITIONS = {
  ASSIGNED: new Set(["PICKED_UP"]),
  PICKED_UP: new Set(),
  IN_TRANSIT: new Set(["DELIVERED", "FAILED"]),
};

function distanceMeters(a, b) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const latDelta = radians(b.lat - a.lat);
  const lngDelta = radians(b.lng - a.lng);
  const haversine = Math.sin(latDelta / 2) ** 2
    + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lngDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export async function listCourierPackages(courierId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city, p.lat AS "latitude",
            p.lng AS "longitude", p.description, p.weight_kg AS "weightKg",
            p.amount_to_collect AS "price", p.payment_method AS "paymentMethod", p.status,
            p.trip_id AS "tripId", p.stop_order AS "stopOrder", p.updated_at AS "updatedAt",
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
      `SELECT p.id, p.status, p.assigned_to, p.trip_id,
              t.status AS "tripStatus"
       FROM packages p LEFT JOIN trips t ON t.id = p.trip_id
       WHERE p.id = $1 FOR UPDATE OF p`,
      [packageId]
    );
    const pkg = rows[0];
    if (!pkg) throw httpError(404, "Package not found");
    if (pkg.assigned_to !== courierId) throw httpError(403, "This package is not assigned to you");

    const allowed = TRANSITIONS[pkg.status];
    if (!allowed || !allowed.has(input.status)) {
      throw httpError(409, `Cannot change status from ${pkg.status} to ${input.status}`);
    }

    if (input.status === "PICKED_UP" && pkg.tripStatus !== "PLANNED") {
      throw httpError(409, "This package must be included in the admin's planned run before pickup can be recorded.");
    }

    if ((input.status === "DELIVERED" || input.status === "FAILED") && pkg.tripStatus !== "ACTIVE") {
      throw httpError(409, "This package can only be resolved while its delivery run is active.");
    }

    if (input.status === "DELIVERED" || input.status === "FAILED") {
      const { rows: nextStops } = await client.query(
        `SELECT id FROM packages
         WHERE trip_id = $1 AND status = 'IN_TRANSIT'
         ORDER BY stop_order NULLS LAST, id LIMIT 1`,
        [pkg.trip_id]
      );
      if (nextStops[0]?.id !== packageId) {
        throw httpError(409, "Complete the next stop in this run before resolving another package.");
      }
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
              p.amount_to_collect AS "price", p.updated_at AS "updatedAt"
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
     WHERE assigned_to = $1 AND status = 'IN_TRANSIT'`,
    [courierId]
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
            p.amount_to_collect AS "price"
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
            p.amount_to_collect AS "price", p.payment_method AS "paymentMethod", p.status,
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
    await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [courierId]);
    const { rows: plannedRuns } = await client.query(
      `SELECT id FROM trips WHERE courier_id = $1 AND status = 'PLANNED' FOR UPDATE`,
      [courierId]
    );
    if (!plannedRuns[0]) throw httpError(409, "There is no run planned for you. Ask the dispatcher to prepare one.");

    const runId = plannedRuns[0].id;
    const { rows: runPackages } = await client.query(
      `SELECT id, status, lat, lng, stop_order AS "stopOrder"
       FROM packages WHERE trip_id = $1 AND assigned_to = $2
       ORDER BY stop_order NULLS LAST, id FOR UPDATE`,
      [runId, courierId]
    );
    if (!runPackages.length) throw httpError(409, "This run has no packages.");
    const notPickedUp = runPackages.filter((pkg) => pkg.status !== "PICKED_UP");
    if (notPickedUp.length) {
      throw httpError(409, "Pick up every package in the planned run before starting it.", {
        packageIds: notPickedUp.map((pkg) => pkg.id),
      });
    }

    const { rows: locationRows } = await client.query(
      `SELECT latitude, longitude, last_location_at AS "lastLocationAt"
       FROM delivery_profiles WHERE user_id = $1`,
      [courierId]
    );
    const location = locationRows[0];
    const locationIsFresh = location?.lastLocationAt
      && Date.now() - new Date(location.lastLocationAt).getTime() <= 30 * 60 * 1000;
    let current = locationIsFresh
      && location.latitude !== null && location.latitude !== undefined
      && location.longitude !== null && location.longitude !== undefined
      && Number.isFinite(Number(location.latitude))
      && Number.isFinite(Number(location.longitude))
      ? { lat: Number(location.latitude), lng: Number(location.longitude) }
      : null;
    const remaining = [...runPackages];
    const ordered = [];
    while (remaining.length) {
      let bestIndex = 0;
      if (current) {
        let bestDistance = Infinity;
        remaining.forEach((pkg, index) => {
          const distance = distanceMeters(current, { lat: Number(pkg.lat), lng: Number(pkg.lng) });
          if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = index;
          }
        });
      }
      const [next] = remaining.splice(bestIndex, 1);
      ordered.push(next);
      current = { lat: Number(next.lat), lng: Number(next.lng) };
    }

    const orderedIds = ordered.map((pkg) => pkg.id);
    await client.query(
      `UPDATE trips SET status = 'ACTIVE', started_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [runId]
    );
    const { rows: updatedPackages } = await client.query(
      `WITH selected AS (
         SELECT package_id, ordinal::int AS stop_order
         FROM unnest($2::int[]) WITH ORDINALITY AS item(package_id, ordinal)
       )
       UPDATE packages p
       SET status = 'IN_TRANSIT', stop_order = selected.stop_order, updated_at = CURRENT_TIMESTAMP
       FROM selected WHERE p.id = selected.package_id
       RETURNING p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
                 p.customer_phone AS "customerPhone", p.address, p.city, p.status,
                 p.stop_order AS "stopOrder", p.amount_to_collect AS "price", p.payment_method AS "paymentMethod",
                 p.updated_at AS "updatedAt"`,
      [runId, orderedIds]
    );
    const { rows: tripRows } = await client.query(
      `SELECT id, status, started_at AS "startedAt", ended_at AS "endedAt" FROM trips WHERE id = $1`,
      [runId]
    );
    return { trip: tripRows[0], packages: updatedPackages.sort((a, b) => a.stopOrder - b.stopOrder) };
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
     WHERE t.courier_id = $1 AND t.status IN ('PLANNED', 'ACTIVE')
     ORDER BY t.id DESC LIMIT 1`,
    [courierId]
  );
  if (!rows[0]) return null;

  // The admin-planned run and completed stops stay visible until the courier ends it.
  const { rows: packages } = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city,
            p.lat AS "latitude", p.lng AS "longitude", p.status,
            p.stop_order AS "stopOrder", p.amount_to_collect AS "price", p.payment_method AS "paymentMethod"
     FROM packages p
     WHERE p.trip_id = $1
     ORDER BY p.stop_order NULLS LAST, p.id`,
    [rows[0].id]
  );

  return { ...rows[0], packages };
}

export async function endCourierTrip(courierId) {
  const trip = await withTransaction(async (client) => {
    await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [courierId]);
    const { rows: active } = await client.query(
      `SELECT id FROM trips WHERE courier_id = $1 AND status = 'ACTIVE' FOR UPDATE`,
      [courierId]
    );
    if (!active[0]) throw httpError(409, "No active trip");

    const { rows: pendingPackages } = await client.query(
      `SELECT id FROM packages WHERE trip_id = $1 AND status IN ('ASSIGNED', 'PICKED_UP', 'IN_TRANSIT')`,
      [active[0].id]
    );
    if (pendingPackages.length > 0) {
      throw httpError(
        409,
        "Cannot end the run until every package is delivered or marked failed."
      );
    }

    const { rows: runPackages } = await client.query(
      `SELECT id FROM packages WHERE trip_id = $1`,
      [active[0].id]
    );
    if (!runPackages.length) throw httpError(409, "Cannot end an empty run.");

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
