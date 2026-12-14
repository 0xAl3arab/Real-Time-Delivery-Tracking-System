import pool from "../../config/db.js";
import { httpError } from "../../utils/validation.js";
import { createUserAccount, hashPassword } from "../users/users.service.js";

const ACTIVE_STATUSES = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"];

const COURIER_SELECT = `
  SELECT u.id, u.name, u.email, u.phone, u.role,
         u.created_at AS "createdAt", u.updated_at AS "updatedAt",
         COALESCE(dp.is_active, TRUE) AS "isActive",
         dp.latitude, dp.longitude, dp.last_location_at AS "lastLocationAt"
  FROM users u
  LEFT JOIN delivery_profiles dp ON dp.user_id = u.id
`;

function formatCourier(row) {
  const hasLocation = row.latitude !== null && row.longitude !== null;
  const isFresh = row.lastLocationAt
    && Date.now() - new Date(row.lastLocationAt).getTime() <= 2 * 60 * 1000;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: row.isActive ?? true,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    lastLocationAt: row.lastLocationAt ?? null,
    locationStatus: hasLocation ? (isFresh ? "AVAILABLE" : "STALE") : "UNAVAILABLE",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function throwIfDuplicate(err) {
  if (err.code === "23505") {
    const isPhone = String(err.constraint || err.detail || "").toLowerCase().includes("phone");
    throw httpError(409, isPhone ? "Phone is already registered" : "Email is already registered");
  }
  throw err;
}

async function findCourierOrThrow(id) {
  const { rows } = await pool.query("SELECT id FROM users WHERE id = $1 AND role = 'DELIVERY'", [id]);
  if (!rows[0]) throw httpError(404, "Courier not found");
}

export async function createCourier({ name, email, phone, password }) {
  try {
    const user = await createUserAccount({
      name,
      email,
      phone,
      password,
      role: "DELIVERY",
      createDeliveryProfile: true,
    });
    return getCourierById(user.id);
  } catch (err) {
    throwIfDuplicate(err);
  }
}

export async function listCouriers({ isActive }) {
  const values = [];
  let where = "WHERE u.role = 'DELIVERY'";
  if (isActive !== undefined) {
    values.push(isActive);
    where += ` AND COALESCE(dp.is_active, TRUE) = $1`;
  }

  const { rows } = await pool.query(`${COURIER_SELECT} ${where} ORDER BY u.created_at DESC`, values);
  return rows.map(formatCourier);
}

export async function getCourierById(id) {
  const { rows } = await pool.query(`${COURIER_SELECT} WHERE u.id = $1 AND u.role = 'DELIVERY'`, [id]);
  if (!rows[0]) throw httpError(404, "Courier not found");
  return formatCourier(rows[0]);
}

export async function updateCourier(id, data) {
  await findCourierOrThrow(id);

  const updates = [];
  const values = [];
  if (data.name !== undefined) {
    values.push(data.name);
    updates.push(`name = $${values.length}`);
  }
  if (data.phone !== undefined) {
    values.push(data.phone);
    updates.push(`phone = $${values.length}`);
  }
  updates.push("updated_at = CURRENT_TIMESTAMP");
  values.push(id);

  try {
    await pool.query(`UPDATE users SET ${updates.join(", ")} WHERE id = $${values.length}`, values);
    return getCourierById(id);
  } catch (err) {
    throwIfDuplicate(err);
  }
}

export async function updateCourierStatus(id, isActive) {
  await findCourierOrThrow(id);

  if (!isActive) {
    // Check for active packages
    const { rows: pkgRows } = await pool.query(
      `SELECT COUNT(*)::int AS count FROM packages WHERE assigned_to = $1 AND status = ANY($2::text[])`,
      [id, ACTIVE_STATUSES]
    );
    if (pkgRows[0].count > 0) {
      throw httpError(
        409,
        `Cannot deactivate courier with ${pkgRows[0].count} active package(s) in ASSIGNED, PICKED_UP, or IN_TRANSIT`
      );
    }
    // Check for active trip
    const { rows: tripRows } = await pool.query(
      `SELECT COUNT(*)::int AS count FROM trips WHERE courier_id = $1 AND status = 'ACTIVE'`,
      [id]
    );
    if (tripRows[0].count > 0) {
      throw httpError(
        409,
        `Cannot deactivate courier with an active trip`
      );
    }
  }

  await pool.query(
    `INSERT INTO delivery_profiles (user_id, is_active) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET is_active = EXCLUDED.is_active, updated_at = CURRENT_TIMESTAMP`,
    [id, isActive]
  );

  return getCourierById(id);
}

export async function resetCourierPassword(id, password) {
  await findCourierOrThrow(id);
  const passwordHash = await hashPassword(password);
  await pool.query("UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [
    passwordHash,
    id,
  ]);
}

export async function getCourierMonitoring() {
  const { rows: couriers } = await pool.query(`${COURIER_SELECT} WHERE u.role = 'DELIVERY' ORDER BY u.name ASC`);
  const { rows: counts } = await pool.query(
    `SELECT assigned_to AS "driverId", status, COUNT(*)::int AS count
     FROM packages WHERE assigned_to IS NOT NULL GROUP BY assigned_to, status`
  );

  return couriers.map((courier) => {
    const statusCounts = {};
    let activePackagesCount = 0;

    for (const row of counts) {
      if (row.driverId === courier.id) {
        statusCounts[row.status] = row.count;
        if (ACTIVE_STATUSES.includes(row.status)) {
          activePackagesCount += row.count;
        }
      }
    }

    return {
      ...formatCourier(courier),
      activePackagesCount,
      statusCounts,
    };
  });
}

export async function getCourierActivePackages(id) {
  await findCourierOrThrow(id);

  const { rows } = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city,
            p.weight_kg AS "weightKg", p.amount_to_collect AS "price",
            p.status, p.updated_at AS "updatedAt",
            s.id AS "shopId", s.name AS "shopName"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     WHERE p.assigned_to = $1 AND p.status = ANY($2::text[])
     ORDER BY p.updated_at DESC`,
    [id, ACTIVE_STATUSES]
  );

  return rows.map(({ shopId, shopName, ...pkg }) => ({
    ...pkg,
    amountToCollect: pkg.price,
    shop: { id: shopId, name: shopName },
  }));
}
