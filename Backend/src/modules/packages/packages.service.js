import crypto from "crypto";
import pool, { withTransaction } from "../../config/db.js";
import { httpError } from "../../utils/validation.js";
import { ensureActiveShop } from "../shops/shops.service.js";
import { publishPackageStatus } from "../../realtime.js";

const PACKAGE_SELECT = `
  SELECT p.id, p.tracking_number AS "trackingNumber", p.shop_id AS "shopId",
         p.customer_name AS "customerName", p.customer_phone AS "customerPhone",
         p.address, p.city, p.lat AS "latitude", p.lng AS "longitude",
         p.description, p.weight_kg AS "weightKg", p.amount_to_collect AS "price",
         p.product_price AS "productPrice", p.amount_to_collect AS "amountToCollect",
         p.payment_method AS "paymentMethod", p.status, p.assigned_to AS "driverId",
         p.created_at AS "createdAt", p.updated_at AS "updatedAt",
         s.name AS "shopName", s.phone AS "shopPhone",
         s.address AS "shopAddress", s.is_active AS "shopIsActive"
  FROM packages p
  JOIN shops s ON s.id = p.shop_id
`;

function formatPkg(row) {
  const { shopName, shopPhone, shopAddress, shopIsActive, ...pkg } = row;
  return {
    ...pkg,
    amountToCollect: pkg.amountToCollect ?? pkg.price,
    productPrice: pkg.productPrice ?? pkg.price,
    shop: {
      id: pkg.shopId,
      name: shopName,
      phone: shopPhone,
      address: shopAddress,
      isActive: shopIsActive,
    },
  };
}

export async function createPackage(input) {
  await ensureActiveShop(input.shopId);

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const trackingNumber = `DLV-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    try {
      const { rows } = await pool.query(
        `INSERT INTO packages (
           tracking_number, shop_id, customer_name, customer_phone,
           address, city, lat, lng, description,
           weight_kg, price, product_price, amount_to_collect, payment_method, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'RECEIVED')
         RETURNING id`,
        [
          trackingNumber,
          input.shopId,
          input.customerName,
          input.customerPhone,
          input.address,
          input.city,
          input.latitude,
          input.longitude,
          input.description,
          input.weightKg,
          input.amountToCollect,
          input.productPrice,
          input.amountToCollect,
          input.paymentMethod,
        ]
      );
      return getPackageById(rows[0].id);
    } catch (err) {
      const isCollision = err.code === "23505" && String(err.constraint || "").includes("tracking");
      if (isCollision && attempt < 5) continue;
      throw err;
    }
  }

  throw new Error("Failed to generate a unique tracking number");
}

export async function listPackages({ status, shopId, city, search, page, limit }) {
  const conditions = [];
  const values = [];

  if (status) {
    values.push(status);
    conditions.push(`p.status = $${values.length}`);
  }
  if (shopId) {
    values.push(shopId);
    conditions.push(`p.shop_id = $${values.length}`);
  }
  if (city) {
    values.push(`%${city}%`);
    conditions.push(`p.city ILIKE $${values.length}`);
  }
  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(p.tracking_number ILIKE $${values.length} OR p.customer_name ILIKE $${values.length})`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const offset = (page - 1) * limit;

  const listRes = await pool.query(
    `${PACKAGE_SELECT} ${where} ORDER BY p.created_at DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM packages p ${where}`, values);
  const total = countRes.rows[0].total;

  return {
    packages: listRes.rows.map(formatPkg),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

export async function getPackageById(id) {
  const { rows } = await pool.query(`${PACKAGE_SELECT} WHERE p.id = $1`, [id]);
  if (!rows[0]) throw httpError(404, "Package not found");
  return formatPkg(rows[0]);
}

export async function getPackageByTrackingNumber(trackingNumber) {
  const { rows } = await pool.query(`${PACKAGE_SELECT} WHERE p.tracking_number = $1`, [trackingNumber]);
  if (!rows[0]) throw httpError(404, "Package not found");
  return formatPkg(rows[0]);
}

const COLUMN_MAP = {
  customerName: "customer_name",
  customerPhone: "customer_phone",
  address: "address",
  city: "city",
  latitude: "lat",
  longitude: "lng",
  description: "description",
  weightKg: "weight_kg",
  productPrice: "product_price",
};

export async function updatePackage(id, data) {
  const existing = await getPackageById(id);
  if (existing.status !== "RECEIVED") {
    throw httpError(409, "Package can only be updated while status is RECEIVED");
  }

  const updates = [];
  const values = [];
  for (const [key, column] of Object.entries(COLUMN_MAP)) {
    if (data[key] !== undefined) {
      values.push(data[key]);
      updates.push(`${column} = $${values.length}`);
    }
  }
  const amountToCollect = data.amountToCollect ?? data.price;
  if (amountToCollect !== undefined) {
    values.push(amountToCollect);
    updates.push(`amount_to_collect = $${values.length}`);
    values.push(amountToCollect);
    updates.push(`price = $${values.length}`);
  }
  updates.push("updated_at = CURRENT_TIMESTAMP");
  values.push(id);

  await pool.query(`UPDATE packages SET ${updates.join(", ")} WHERE id = $${values.length}`, values);
  return getPackageById(id);
}

export async function updatePackageCoordinates(id, latitude, longitude) {
  await getPackageById(id);
  const { rows } = await pool.query(
    `UPDATE packages
     SET lat = $1, lng = $2, updated_at = CURRENT_TIMESTAMP
     WHERE id = $3
     RETURNING id, tracking_number AS "trackingNumber", lat AS "latitude", lng AS "longitude"`,
    [latitude, longitude, id]
  );
  return rows[0];
}

export async function deletePackage(id) {
  const existing = await getPackageById(id);
  if (existing.status !== "RECEIVED") {
    throw httpError(409, "Package can only be deleted while status is RECEIVED");
  }
  await pool.query("DELETE FROM packages WHERE id = $1", [id]);
}

export async function listFailedPackages({ shopId, courierId, city, page, limit }) {
  const conditions = ["p.status = 'FAILED'"];
  const values = [];

  if (shopId) {
    values.push(shopId);
    conditions.push(`p.shop_id = $${values.length}`);
  }
  if (courierId) {
    values.push(courierId);
    conditions.push(`p.assigned_to = $${values.length}`);
  }
  if (city) {
    values.push(`%${city}%`);
    conditions.push(`p.city ILIKE $${values.length}`);
  }

  const where = `WHERE ${conditions.join(" AND ")}`;
  const offset = (page - 1) * limit;

  const listRes = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.shop_id AS "shopId",
            p.customer_name AS "customerName", p.customer_phone AS "customerPhone",
            p.address, p.city, p.lat AS "latitude", p.lng AS "longitude",
            p.description, p.weight_kg AS "weightKg", p.amount_to_collect AS "price",
            p.product_price AS "productPrice", p.amount_to_collect AS "amountToCollect",
            p.payment_method AS "paymentMethod",
            p.status, p.assigned_to AS "driverId",
            p.created_at AS "createdAt", p.updated_at AS "updatedAt",
            s.name AS "shopName", s.phone AS "shopPhone",
            s.address AS "shopAddress", s.is_active AS "shopIsActive",
            u.id AS "courierId", u.name AS "courierName",
            u.email AS "courierEmail", u.phone AS "courierPhone",
            (SELECT COUNT(*)::int FROM delivery_attempts da WHERE da.package_id = p.id) AS "attemptCount",
            (SELECT failure_reason FROM delivery_attempts da WHERE da.package_id = p.id AND da.result = 'FAILED' ORDER BY da.attempted_at DESC LIMIT 1) AS "latestFailureReason",
            (SELECT attempted_at FROM delivery_attempts da WHERE da.package_id = p.id AND da.result = 'FAILED' ORDER BY da.attempted_at DESC LIMIT 1) AS "lastAttemptedAt"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     LEFT JOIN users u ON u.id = p.assigned_to
     ${where}
     ORDER BY p.updated_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM packages p ${where}`, values);
  const total = countRes.rows[0].total;

  const packages = listRes.rows.map((row) => {
    const {
      courierId: cId,
      courierName,
      courierEmail,
      courierPhone,
      attemptCount,
      latestFailureReason,
      lastAttemptedAt,
      ...rest
    } = row;

    return {
      ...formatPkg(rest),
      courier: cId ? { id: cId, name: courierName, email: courierEmail, phone: courierPhone } : null,
      attemptCount,
      latestFailureReason: latestFailureReason ?? null,
      lastAttemptedAt: lastAttemptedAt ?? null,
    };
  });

  return {
    packages,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

export async function retryFailedPackage(id) {
  let trackingNumber;
  await withTransaction(async (client) => {
    const { rows } = await client.query("SELECT id, tracking_number AS \"trackingNumber\", status, assigned_to AS \"assignedCourierId\" FROM packages WHERE id = $1 FOR UPDATE", [id]);
    if (!rows[0]) throw httpError(404, "Package not found");
    if (rows[0].status !== "FAILED") throw httpError(409, "Only FAILED packages can be retried");
    trackingNumber = rows[0].trackingNumber;

    if (!rows[0].assignedCourierId) {
      throw httpError(409, "This failed package has no assigned courier. Return it to the depot for reassignment.");
    }
    await client.query(
      "UPDATE packages SET status = 'ASSIGNED', trip_id = NULL, stop_order = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1",
      [id]
    );
  });

  const pkg = await getPackageById(id);
  publishPackageStatus(trackingNumber, pkg.status, pkg.updatedAt);
  return pkg;
}

export async function returnFailedPackage(id) {
  let trackingNumber;
  await withTransaction(async (client) => {
    const { rows } = await client.query("SELECT id, tracking_number AS \"trackingNumber\", status, assigned_to AS \"assignedCourierId\" FROM packages WHERE id = $1 FOR UPDATE", [id]);
    if (!rows[0]) throw httpError(404, "Package not found");
    if (rows[0].status !== "FAILED") throw httpError(409, "Only FAILED packages can be returned to the depot");
    trackingNumber = rows[0].trackingNumber;

    await client.query("UPDATE packages SET status = 'RETURNED', assigned_to = NULL, trip_id = NULL, stop_order = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1", [id]);
  });

  const pkg = await getPackageById(id);
  publishPackageStatus(trackingNumber, pkg.status, pkg.updatedAt);
  return pkg;
}

export async function getPackageHistory(id) {
  const { rows: pkgRows } = await pool.query(
    `SELECT id, tracking_number AS "trackingNumber", status FROM packages WHERE id = $1`,
    [id]
  );
  if (!pkgRows[0]) throw httpError(404, "Package not found");

  const { rows: attemptRows } = await pool.query(
    `SELECT da.id, da.result, da.failure_reason AS "failureReason", da.attempted_at AS "attemptedAt",
            u.id AS "courierId", u.name AS "courierName", u.email AS "courierEmail", u.phone AS "courierPhone"
     FROM delivery_attempts da
     JOIN users u ON u.id = da.driver_id
     WHERE da.package_id = $1
     ORDER BY da.attempted_at DESC`,
    [id]
  );

  return {
    package: pkgRows[0],
    attempts: attemptRows.map((row) => ({
      id: row.id,
      result: row.result,
      failureReason: row.failureReason,
      attemptedAt: row.attemptedAt,
      courier: {
        id: row.courierId,
        name: row.courierName,
        email: row.courierEmail,
        phone: row.courierPhone,
      },
    })),
  };
}
