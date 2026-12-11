import pool from "../../config/db.js";
import { httpError } from "../../utils/validation.js";

const SHOP_COLUMNS = `
  id, name, phone, address,
  is_active AS "isActive",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

function throwIfDuplicateName(err) {
  if (err.code === "23505") {
    throw httpError(409, "A shop with this name already exists");
  }
  throw err;
}

export async function createShop({ name, phone, address }) {
  try {
    const { rows } = await pool.query(
      `INSERT INTO shops (name, phone, address) VALUES ($1, $2, $3) RETURNING ${SHOP_COLUMNS}`,
      [name, phone, address]
    );
    return rows[0];
  } catch (err) {
    throwIfDuplicateName(err);
  }
}

export async function listShops({ isActive, search, page, limit }) {
  const conditions = [];
  const values = [];

  if (isActive !== undefined) {
    values.push(isActive);
    conditions.push(`is_active = $${values.length}`);
  }
  if (search) {
    values.push(`%${search}%`);
    conditions.push(`name ILIKE $${values.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const offset = (page - 1) * limit;

  const listRes = await pool.query(
    `SELECT ${SHOP_COLUMNS} FROM shops ${where} ORDER BY created_at DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );
  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM shops ${where}`, values);
  const total = countRes.rows[0].total;

  return {
    shops: listRes.rows,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

export async function getShopById(id) {
  const { rows } = await pool.query(`SELECT ${SHOP_COLUMNS} FROM shops WHERE id = $1`, [id]);
  if (!rows[0]) throw httpError(404, "Shop not found");
  return rows[0];
}

export async function ensureActiveShop(id) {
  const shop = await getShopById(id);
  if (!shop.isActive) throw httpError(400, "Deactivated shop cannot be used for new packages");
  return shop;
}

export async function updateShop(id, data) {
  await getShopById(id);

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
  if (data.address !== undefined) {
    values.push(data.address);
    updates.push(`address = $${values.length}`);
  }
  updates.push("updated_at = CURRENT_TIMESTAMP");
  values.push(id);

  try {
    const { rows } = await pool.query(
      `UPDATE shops SET ${updates.join(", ")} WHERE id = $${values.length} RETURNING ${SHOP_COLUMNS}`,
      values
    );
    return rows[0];
  } catch (err) {
    throwIfDuplicateName(err);
  }
}

export async function updateShopStatus(id, isActive) {
  await getShopById(id);
  const { rows } = await pool.query(
    `UPDATE shops SET is_active = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING ${SHOP_COLUMNS}`,
    [isActive, id]
  );
  return rows[0];
}

export async function deleteShop(id) {
  await getShopById(id);
  const { rows } = await pool.query("SELECT COUNT(*)::int AS count FROM packages WHERE shop_id = $1", [id]);
  if (rows[0].count > 0) {
    throw httpError(409, "Cannot delete a shop that has packages. Please deactivate it instead.");
  }
  await pool.query("DELETE FROM shops WHERE id = $1", [id]);
}
