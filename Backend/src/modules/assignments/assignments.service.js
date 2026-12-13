import pool, { withTransaction } from "../../config/db.js";
import { httpError } from "../../utils/validation.js";
import { publishPackageStatus } from "../../realtime.js";

const SELECT_SQL = `
  SELECT p.id, p.tracking_number AS "trackingNumber", p.shop_id AS "shopId",
         p.customer_name AS "customerName", p.customer_phone AS "customerPhone",
         p.address, p.city, p.lat AS "latitude", p.lng AS "longitude",
         p.weight_kg AS "weightKg", p.price AS "price",
         p.status, p.assigned_to AS "driverId",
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

async function checkBatchPackages(client, packageIds, expectedStatus) {
  const { rows } = await client.query(
    `SELECT id, tracking_number AS "trackingNumber", status
     FROM packages WHERE id = ANY($1::int[]) FOR UPDATE`,
    [packageIds]
  );

  const failures = [];
  for (const id of packageIds) {
    const pkg = rows.find((item) => item.id === id);
    if (!pkg) {
      failures.push({ packageId: id, reason: "Package not found" });
    } else if (pkg.status !== expectedStatus) {
      failures.push({
        packageId: id,
        trackingNumber: pkg.trackingNumber,
        reason: `Package status is ${pkg.status}; expected ${expectedStatus}`,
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
  const conditions = ["p.status = 'RECEIVED'"];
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
  const packages = await withTransaction(async (client) => {
    await ensureActiveCourier(client, courierId);
    await checkBatchPackages(client, packageIds, "RECEIVED");

    await client.query(
      `UPDATE packages SET assigned_to = $1, status = 'ASSIGNED', updated_at = CURRENT_TIMESTAMP
       WHERE id = ANY($2::int[])`,
      [courierId, packageIds]
    );

    const { rows } = await client.query(`${SELECT_SQL} WHERE p.id = ANY($1::int[]) ORDER BY p.id ASC`, [packageIds]);
    return rows.map(formatPkg);
  });

  packages.forEach((pkg) => publishPackageStatus(pkg.trackingNumber, pkg.status, pkg.updatedAt));
  return packages;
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
  return withTransaction(async (client) => {
    await ensureActiveCourier(client, courierId);
    await checkBatchPackages(client, packageIds, "ASSIGNED");

    await client.query(
      `UPDATE packages SET assigned_to = $1, updated_at = CURRENT_TIMESTAMP WHERE id = ANY($2::int[])`,
      [courierId, packageIds]
    );

    const { rows } = await client.query(`${SELECT_SQL} WHERE p.id = ANY($1::int[]) ORDER BY p.id ASC`, [packageIds]);
    return rows.map(formatPkg);
  });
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
