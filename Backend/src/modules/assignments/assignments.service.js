import pool, { withTransaction } from "../../config/db.js";
import { httpError } from "../../utils/validation.js";
import { publishPackageStatus } from "../../realtime.js";

const SELECT_SQL = `
  SELECT p.id, p.tracking_number AS "trackingNumber", p.shop_id AS "shopId",
         p.customer_name AS "customerName", p.customer_phone AS "customerPhone",
         p.address, p.city, p.lat AS "latitude", p.lng AS "longitude",
         p.weight_kg AS "weightKg", p.price AS "price",
         p.status, p.assigned_to AS "driverId",
         p.trip_id AS "tripId", p.stop_order AS "stopOrder",
         p.created_at AS "createdAt", p.updated_at AS "updatedAt",
         s.name AS "shopName"
  FROM packages p
  JOIN shops s ON s.id = p.shop_id
`;

function formatPkg(row) {
  const { shopName, ...pkg } = row;
  return { ...pkg, amountToCollect: pkg.price, shop: { id: pkg.shopId, name: shopName } };
}

async function ensureActiveCourier(client, courierId) {
  const { rows } = await client.query(
    `SELECT u.id, u.name, u.email, u.phone, COALESCE(dp.is_active, TRUE) AS "isActive"
     FROM users u
     LEFT JOIN delivery_profiles dp ON dp.user_id = u.id
     WHERE u.id = $1 AND u.role = 'DELIVERY'`,
    [courierId]
  );

  if (!rows[0]) throw httpError(404, "Courier not found");
  if (!rows[0].isActive) throw httpError(400, "Deactivated courier cannot receive packages");
  return rows[0];
}

async function ensureCourierHasNoOpenRun(client, courierId) {
  await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [courierId]);
  const { rows } = await client.query(
    `SELECT id FROM trips WHERE courier_id = $1 AND status IN ('PLANNED', 'ACTIVE') FOR UPDATE`,
    [courierId]
  );
  if (rows[0]) {
    throw httpError(409, "This courier already has an unfinished run. Finish it before assigning another batch.");
  }
}

async function checkBatchPackages(client, packageIds, expectedStatus) {
  const expectedStatuses = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
  const { rows } = await client.query(
    `SELECT id, tracking_number AS "trackingNumber", status, trip_id AS "tripId", lat, lng
     FROM packages WHERE id = ANY($1::int[]) FOR UPDATE`,
    [packageIds]
  );

  const failures = [];
  const packagesById = new Map(rows.map((pkg) => [pkg.id, pkg]));
  for (const id of packageIds) {
    const pkg = packagesById.get(id);
    if (!pkg) {
      failures.push({ packageId: id, reason: "Package not found" });
    } else if (!expectedStatuses.includes(pkg.status)) {
      failures.push({
        packageId: id,
        trackingNumber: pkg.trackingNumber,
        reason: `Package status is ${pkg.status}; expected ${expectedStatuses.join(" or ")}`,
      });
    } else if (pkg.tripId) {
      failures.push({
        packageId: id,
        trackingNumber: pkg.trackingNumber,
        reason: "Package is already included in a delivery run",
      });
    } else if (pkg.lat === null || pkg.lng === null) {
      failures.push({
        packageId: id,
        trackingNumber: pkg.trackingNumber,
        reason: "Package needs destination coordinates before it can be assigned into a delivery run",
      });
    }
  }

  if (failures.length > 0) {
    const isConflict = failures.some((f) => f.trackingNumber);
    throw httpError(
      isConflict ? 409 : 404,
      "Assignment failed because one or more packages are invalid",
      { failures }
    );
  }
}

export async function listUnassignedPackages({ shopId, city, page, limit }) {
  const conditions = ["p.status IN ('RECEIVED', 'RETURNED')"];
  const values = [];

  if (shopId) {
    values.push(shopId);
    conditions.push(`p.shop_id = $${values.length}`);
  }
  if (city) {
    values.push(`%${city}%`);
    conditions.push(`p.city ILIKE $${values.length}`);
  }

  const where = `WHERE ${conditions.join(" AND ")}`;
  const offset = (page - 1) * limit;

  const listRes = await pool.query(
    `${SELECT_SQL} ${where} ORDER BY p.created_at ASC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM packages p ${where}`, values);
  const total = countRes.rows[0].total;

  return {
    packages: listRes.rows.map(formatPkg),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

export async function assignPackages({ courierId, packageIds }) {
  const result = await withTransaction(async (client) => {
    await ensureActiveCourier(client, courierId);
    await ensureCourierHasNoOpenRun(client, courierId);
    await checkBatchPackages(client, packageIds, ["RECEIVED", "RETURNED"]);

    const { rows: tripRows } = await client.query(
      `INSERT INTO trips (courier_id, status) VALUES ($1, 'PLANNED') RETURNING id`,
      [courierId]
    );
    const runId = tripRows[0].id;
    await client.query(
      `WITH selected AS (
         SELECT package_id, ordinal::int AS stop_order
         FROM unnest($3::int[]) WITH ORDINALITY AS item(package_id, ordinal)
       )
       UPDATE packages p
       SET assigned_to = $1, status = 'ASSIGNED', trip_id = $2,
           stop_order = selected.stop_order, updated_at = CURRENT_TIMESTAMP
       FROM selected WHERE p.id = selected.package_id`,
      [courierId, runId, packageIds]
    );

    const { rows } = await client.query(`${SELECT_SQL} WHERE p.id = ANY($1::int[]) ORDER BY p.id ASC`, [packageIds]);
    return {
      run: await getRunWithPackages(client, runId),
      packages: rows.map(formatPkg),
    };
  });

  result.packages.forEach((pkg) => publishPackageStatus(pkg.trackingNumber, pkg.status, pkg.updatedAt));
  return result;
}

export async function unassignPackages({ packageIds }) {
  const packages = await withTransaction(async (client) => {
    await checkBatchPackages(client, packageIds, "ASSIGNED");

    await client.query(
      `UPDATE packages SET assigned_to = NULL, status = 'RECEIVED', updated_at = CURRENT_TIMESTAMP
       WHERE id = ANY($1::int[])`,
      [packageIds]
    );

    const { rows } = await client.query(`${SELECT_SQL} WHERE p.id = ANY($1::int[]) ORDER BY p.id ASC`, [packageIds]);
    return rows.map(formatPkg);
  });

  packages.forEach((pkg) => publishPackageStatus(pkg.trackingNumber, pkg.status, pkg.updatedAt));
  return packages;
}

export async function reassignPackages({ courierId, packageIds }) {
  const result = await withTransaction(async (client) => {
    await ensureActiveCourier(client, courierId);
    await ensureCourierHasNoOpenRun(client, courierId);
    await checkBatchPackages(client, packageIds, "ASSIGNED");

    const { rows: tripRows } = await client.query(
      `INSERT INTO trips (courier_id, status) VALUES ($1, 'PLANNED') RETURNING id`,
      [courierId]
    );
    const runId = tripRows[0].id;
    await client.query(
      `WITH selected AS (
         SELECT package_id, ordinal::int AS stop_order
         FROM unnest($3::int[]) WITH ORDINALITY AS item(package_id, ordinal)
       )
       UPDATE packages p
       SET assigned_to = $1, trip_id = $2, stop_order = selected.stop_order,
           updated_at = CURRENT_TIMESTAMP
       FROM selected WHERE p.id = selected.package_id`,
      [courierId, runId, packageIds]
    );

    const { rows } = await client.query(`${SELECT_SQL} WHERE p.id = ANY($1::int[]) ORDER BY p.id ASC`, [packageIds]);
    return {
      run: await getRunWithPackages(client, runId),
      packages: rows.map(formatPkg),
    };
  });

  result.packages.forEach((pkg) => publishPackageStatus(pkg.trackingNumber, pkg.status, pkg.updatedAt));
  return result;
}

export async function listCourierPackages({ courierId, status }) {
  const { rows: courierRows } = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, COALESCE(dp.is_active, TRUE) AS "isActive"
     FROM users u
     LEFT JOIN delivery_profiles dp ON dp.user_id = u.id
     WHERE u.id = $1 AND u.role = 'DELIVERY'`,
    [courierId]
  );

  if (!courierRows[0]) throw httpError(404, "Courier not found");

  const values = [courierId];
  let statusFilter = "";
  if (status) {
    values.push(status);
    statusFilter = ` AND p.status = $${values.length}`;
  }

  const { rows } = await pool.query(
    `${SELECT_SQL} WHERE p.assigned_to = $1${statusFilter} ORDER BY p.updated_at DESC`,
    values
  );

  return { courier: courierRows[0], packages: rows.map(formatPkg) };
}

async function getRunWithPackages(client, runId) {
  const { rows: runRows } = await client.query(
    `SELECT t.id, t.courier_id AS "courierId", t.status,
            t.started_at AS "startedAt", t.ended_at AS "endedAt",
            u.name AS "courierName"
     FROM trips t JOIN users u ON u.id = t.courier_id
     WHERE t.id = $1`,
    [runId]
  );
  if (!runRows[0]) return null;
  const { rows: packages } = await client.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.address, p.city, p.lat AS "latitude", p.lng AS "longitude",
            p.weight_kg AS "weightKg", p.status, p.stop_order AS "stopOrder",
            s.name AS "shopName"
     FROM packages p JOIN shops s ON s.id = p.shop_id
     WHERE p.trip_id = $1
     ORDER BY p.stop_order NULLS LAST, p.id`,
    [runId]
  );
  return { ...runRows[0], packages };
}

export async function getCourierOpenRun(courierId) {
  const { rows } = await pool.query(
    `SELECT id FROM trips WHERE courier_id = $1 AND status IN ('PLANNED', 'ACTIVE')
     ORDER BY id DESC LIMIT 1`,
    [courierId]
  );
  if (!rows[0]) {
    return null;
  }

  return getRunWithPackages(pool, rows[0].id);
}

export async function listCourierRuns() {
  const { rows } = await pool.query(
    `SELECT t.id, t.courier_id AS "courierId", u.name AS "courierName",
            t.status, t.started_at AS "startedAt", t.ended_at AS "endedAt",
            p.id AS "packageId", p.tracking_number AS "trackingNumber",
            p.customer_name AS "customerName", p.city, p.status AS "packageStatus"
     FROM trips t
     JOIN users u ON u.id = t.courier_id
     LEFT JOIN packages p ON p.trip_id = t.id
     ORDER BY CASE t.status WHEN 'ACTIVE' THEN 1 WHEN 'PLANNED' THEN 2 ELSE 3 END,
              t.id DESC, p.stop_order NULLS LAST, p.id`
  );

  const runs = new Map();
  for (const row of rows) {
    if (!runs.has(row.id)) {
      runs.set(row.id, {
        id: row.id,
        courierId: row.courierId,
        courierName: row.courierName,
        status: row.status,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        packages: [],
      });
    }

    if (row.packageId) {
      runs.get(row.id).packages.push({
        id: row.packageId,
        trackingNumber: row.trackingNumber,
        customerName: row.customerName,
        city: row.city,
        status: row.packageStatus,
      });
    }
  }

  return [...runs.values()];
}

export async function createCourierRun({ courierId, packageIds }) {
  return withTransaction(async (client) => {
    await ensureActiveCourier(client, courierId);
    await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [courierId]);
    const { rows: openRuns } = await client.query(
      `SELECT id FROM trips WHERE courier_id = $1 AND status IN ('PLANNED', 'ACTIVE') FOR UPDATE`,
      [courierId]
    );
    if (openRuns.length) throw httpError(409, "This courier already has a planned or active run.");

    const { rows: packages } = await client.query(
      `SELECT id, tracking_number AS "trackingNumber", assigned_to AS "courierId",
              status, trip_id AS "tripId", lat, lng
       FROM packages WHERE id = ANY($1::int[]) FOR UPDATE`,
      [packageIds]
    );
    const failures = [];
    for (const id of packageIds) {
      const pkg = packages.find((item) => item.id === id);
      if (!pkg) {
        failures.push({ packageId: id, reason: "Package not found" });
      } else if (pkg.courierId !== courierId || !["ASSIGNED", "PICKED_UP"].includes(pkg.status) || pkg.tripId) {
        failures.push({
          packageId: id,
          trackingNumber: pkg.trackingNumber,
          reason: "Package must be assigned to this courier and not be in another run",
        });
      } else if (pkg.lat === null || pkg.lng === null) {
        failures.push({
          packageId: id,
          trackingNumber: pkg.trackingNumber,
          reason: "Package needs destination coordinates before it can be added to a run",
        });
      }
    }
    if (failures.length) throw httpError(409, "Could not create the run with these packages", { failures });

    const { rows: tripRows } = await client.query(
      `INSERT INTO trips (courier_id, status) VALUES ($1, 'PLANNED') RETURNING id`,
      [courierId]
    );
    const runId = tripRows[0].id;
    await client.query(
      `WITH selected AS (
         SELECT package_id, ordinal::int AS stop_order
         FROM unnest($2::int[]) WITH ORDINALITY AS item(package_id, ordinal)
       )
       UPDATE packages p SET trip_id = $1, stop_order = selected.stop_order
       FROM selected WHERE p.id = selected.package_id`,
      [runId, packageIds]
    );
    return getRunWithPackages(client, runId);
  });
}

export async function replaceCourierRunPackages({ runId, packageIds }) {
  return withTransaction(async (client) => {
    const { rows: candidateRows } = await client.query(
      `SELECT id, courier_id AS "courierId" FROM trips WHERE id = $1`,
      [runId]
    );
    if (!candidateRows[0]) throw httpError(404, "Delivery run not found");
    await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [candidateRows[0].courierId]);
    const { rows: runRows } = await client.query(
      `SELECT id, courier_id AS "courierId", status FROM trips WHERE id = $1 FOR UPDATE`,
      [runId]
    );
    const run = runRows[0];
    if (!run) throw httpError(404, "Delivery run not found");
    if (run.status !== "PLANNED") throw httpError(409, "Packages cannot be changed after a run has started.");

    const { rows: currentRows } = await client.query(
      `SELECT id, status FROM packages WHERE trip_id = $1 FOR UPDATE`,
      [runId]
    );
    const currentIds = currentRows.map((pkg) => pkg.id);
    const { rows: desiredRows } = await client.query(
      `SELECT id, tracking_number AS "trackingNumber", assigned_to AS "courierId",
              status, trip_id AS "tripId", lat, lng
       FROM packages WHERE id = ANY($1::int[]) FOR UPDATE`,
      [packageIds]
    );
    const failures = [];
    for (const id of packageIds) {
      const pkg = desiredRows.find((item) => item.id === id);
      if (!pkg) {
        failures.push({ packageId: id, reason: "Package not found" });
      } else if (pkg.courierId !== run.courierId || !["ASSIGNED", "PICKED_UP"].includes(pkg.status)) {
        failures.push({
          packageId: id,
          trackingNumber: pkg.trackingNumber,
          reason: "Package must be assigned to this courier and still be awaiting delivery",
        });
      } else if (pkg.tripId && pkg.tripId !== runId) {
        failures.push({
          packageId: id,
          trackingNumber: pkg.trackingNumber,
          reason: "Package belongs to another run",
        });
      } else if (pkg.lat === null || pkg.lng === null) {
        failures.push({
          packageId: id,
          trackingNumber: pkg.trackingNumber,
          reason: "Package needs destination coordinates before it can be added to a run",
        });
      }
    }
    if (failures.length) throw httpError(409, "Could not update the run package list", { failures });

    const removedIds = currentIds.filter((id) => !packageIds.includes(id));
    if (removedIds.length) {
      await client.query(
        `UPDATE packages SET trip_id = NULL, stop_order = NULL
         WHERE id = ANY($1::int[]) AND trip_id = $2`,
        [removedIds, runId]
      );
    }
    if (packageIds.length) {
      await client.query(
        `WITH selected AS (
           SELECT package_id, ordinal::int AS stop_order
           FROM unnest($2::int[]) WITH ORDINALITY AS item(package_id, ordinal)
         )
         UPDATE packages p SET trip_id = $1, stop_order = selected.stop_order
         FROM selected WHERE p.id = selected.package_id`,
        [runId, packageIds]
      );
    } else {
      throw httpError(400, "A planned run must contain at least one package.");
    }
    return getRunWithPackages(client, runId);
  });
}

export async function cancelCourierRun(runId) {
  return withTransaction(async (client) => {
    const { rows: candidateRows } = await client.query(
      `SELECT id, courier_id AS "courierId" FROM trips WHERE id = $1`,
      [runId]
    );
    if (!candidateRows[0]) throw httpError(404, "Delivery run not found");
    await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [candidateRows[0].courierId]);
    const { rows } = await client.query(
      `SELECT id, courier_id AS "courierId", status FROM trips WHERE id = $1 FOR UPDATE`,
      [runId]
    );
    if (!rows[0]) throw httpError(404, "Delivery run not found");
    if (rows[0].status !== "PLANNED") throw httpError(409, "Only a planned run can be cancelled.");
    await client.query(
      `UPDATE packages SET trip_id = NULL, stop_order = NULL
       WHERE trip_id = $1`,
      [runId]
    );
    await client.query(`DELETE FROM trips WHERE id = $1`, [runId]);
    return { cancelled: true, runId };
  });
}
