import pool from "../../config/db.js";

const HISTORY_STATUSES = ["DELIVERED", "FAILED", "RETURNED"];

function buildHistoryWhere({ startDate, endDate, courierId, shopId, status }) {
  const conditions = [];
  const values = [];

  if (status) {
    values.push(status);
    conditions.push(`p.status = $${values.length}`);
  } else {
    values.push(HISTORY_STATUSES);
    conditions.push(`p.status = ANY($${values.length}::text[])`);
  }

  if (courierId) {
    values.push(courierId);
    conditions.push(`p.assigned_to = $${values.length}`);
  }
  if (shopId) {
    values.push(shopId);
    conditions.push(`p.shop_id = $${values.length}`);
  }
  if (startDate) {
    values.push(startDate);
    conditions.push(`p.updated_at >= $${values.length}`);
  }
  if (endDate) {
    values.push(endDate);
    conditions.push(`p.updated_at <= $${values.length}`);
  }

  return { whereSql: `WHERE ${conditions.join(" AND ")}`, values };
}

export async function getDeliveryHistory(filters) {
  const { page, limit } = filters;
  const { whereSql, values } = buildHistoryWhere(filters);
  const offset = (page - 1) * limit;

  const listRes = await pool.query(
    `SELECT p.id, p.tracking_number AS "trackingNumber", p.customer_name AS "customerName",
            p.customer_phone AS "customerPhone", p.address, p.city,
            p.amount_to_collect AS "price", p.status,
            p.created_at AS "createdAt", p.updated_at AS "updatedAt",
            s.id AS "shopId", s.name AS "shopName",
            u.id AS "courierId", u.name AS "courierName",
            u.email AS "courierEmail", u.phone AS "courierPhone"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     LEFT JOIN users u ON u.id = p.assigned_to
     ${whereSql}
     ORDER BY p.updated_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset]
  );

  const countRes = await pool.query(`SELECT COUNT(*)::int AS total FROM packages p ${whereSql}`, values);
  const total = countRes.rows[0].total;

  const packages = listRes.rows.map((row) => ({
    id: row.id,
    trackingNumber: row.trackingNumber,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    address: row.address,
    city: row.city,
    price: row.price,
    amountToCollect: row.price,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    shop: { id: row.shopId, name: row.shopName },
    courier: row.courierId
      ? { id: row.courierId, name: row.courierName, email: row.courierEmail, phone: row.courierPhone }
      : null,
  }));

  return {
    packages,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
  };
}

export async function getStatistics({ startDate, endDate }) {
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
  const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));

  const rangeConditions = [];
  const rangeValues = [];
  if (startDate) {
    rangeValues.push(startDate);
    rangeConditions.push(`p.updated_at >= $${rangeValues.length}`);
  }
  if (endDate) {
    rangeValues.push(endDate);
    rangeConditions.push(`p.updated_at <= $${rangeValues.length}`);
  }
  const rangeSql = rangeConditions.length > 0 ? ` AND ${rangeConditions.join(" AND ")}` : "";

  const statusRes = await pool.query("SELECT status, COUNT(*)::int AS count FROM packages GROUP BY status");
  const todayRes = await pool.query(
  `SELECT p.status, COUNT(*)::int AS count FROM packages p
   WHERE p.status IN ('DELIVERED', 'FAILED') AND p.updated_at >= $1 AND p.updated_at <= $2
     GROUP BY status`,
    [startOfToday, endOfToday]
  );
  const rangeRes = await pool.query(
    `SELECT p.status, COUNT(*)::int AS count FROM packages p
     WHERE p.status IN ('DELIVERED', 'FAILED')${rangeSql}
     GROUP BY p.status`,
    rangeValues
  );
  const courierRes = await pool.query(
    `SELECT p.assigned_to AS "courierId", u.name, u.email,
            COUNT(*) FILTER (WHERE p.status = 'DELIVERED')::int AS "deliveredCount",
            COUNT(*) FILTER (WHERE p.status = 'FAILED')::int AS "failedCount",
            COUNT(*)::int AS "totalCount",
            COALESCE(SUM(p.amount_to_collect) FILTER (WHERE p.status = 'DELIVERED' AND p.payment_method = 'COD'), 0)::float AS "cashCollected"
     FROM packages p
     JOIN users u ON u.id = p.assigned_to
     WHERE p.assigned_to IS NOT NULL AND p.status IN ('DELIVERED', 'FAILED')${rangeSql}
     GROUP BY p.assigned_to, u.name, u.email`,
    rangeValues
  );
  const cashTotalRes = await pool.query(
    `SELECT COALESCE(SUM(p.amount_to_collect), 0)::float AS total
     FROM packages p
     WHERE p.status = 'DELIVERED' AND p.payment_method = 'COD'${rangeSql}`,
    rangeValues
  );

  const totalByStatus = {
    RECEIVED: 0,
    ASSIGNED: 0,
    PICKED_UP: 0,
    IN_TRANSIT: 0,
    DELIVERED: 0,
    FAILED: 0,
    RETURNED: 0,
  };
  let totalPackages = 0;
  for (const row of statusRes.rows) {
    totalByStatus[row.status] = row.count;
    totalPackages += row.count;
  }

  let deliveredToday = 0;
  let failedToday = 0;
  for (const row of todayRes.rows) {
    if (row.status === "DELIVERED") deliveredToday = row.count;
    if (row.status === "FAILED") failedToday = row.count;
  }

  let rangeDelivered = 0;
  let rangeFailed = 0;
  for (const row of rangeRes.rows) {
    if (row.status === "DELIVERED") rangeDelivered = row.count;
    if (row.status === "FAILED") rangeFailed = row.count;
  }

  const totalOutcomes = rangeDelivered + rangeFailed;
  const successRatePercent = totalOutcomes > 0 ? Number(((rangeDelivered / totalOutcomes) * 100).toFixed(2)) : 0;

  let totalCashCollected = Number(Number(cashTotalRes.rows[0]?.total || 0).toFixed(2));
  const deliveriesPerCourier = courierRes.rows.map((row) => {
    const cod = Number(Number(row.cashCollected || 0).toFixed(2));
    return { ...row, cashCollected: cod };
  });

  return {
    totalPackages,
    totalByStatus,
    deliveredToday,
    failedToday,
    totalCashCollected: Number(totalCashCollected.toFixed(2)),
    deliverySuccessRate: {
      delivered: rangeDelivered,
      failed: rangeFailed,
      totalOutcomes,
      successRatePercent,
    },
    deliveriesPerCourier,
  };
}

export async function getCashSummary({ startDate, endDate, courierId }) {
  const conditions = ["p.status = 'DELIVERED'"];
  const values = [];

  if (courierId) {
    values.push(courierId);
    conditions.push(`p.assigned_to = $${values.length}`);
  } else {
    conditions.push("p.assigned_to IS NOT NULL");
  }
  if (startDate) {
    values.push(startDate);
    conditions.push(`p.updated_at >= $${values.length}`);
  }
  if (endDate) {
    values.push(endDate);
    conditions.push(`p.updated_at <= $${values.length}`);
  }

  const { rows } = await pool.query(
    `SELECT p.assigned_to AS "courierId", u.name, u.email, u.phone,
            COUNT(*)::int AS "deliveredCount",
            COALESCE(SUM(p.amount_to_collect), 0)::float AS "cashCollected"
     FROM packages p
     JOIN users u ON u.id = p.assigned_to
     WHERE ${conditions.join(" AND ")}
     GROUP BY p.assigned_to, u.name, u.email, u.phone
     ORDER BY "cashCollected" DESC`,
    values
  );

  let totalCashCollected = 0;
  const couriers = rows.map((row) => {
    const cash = Number(Number(row.cashCollected || 0).toFixed(2));
    totalCashCollected += cash;
    return { ...row, cashCollected: cash };
  });

  return { totalCashCollected: Number(totalCashCollected.toFixed(2)), couriers };
}

function toCsv(headers, rows) {
  const escape = (val) => {
    const str = val === null || val === undefined ? "" : String(val);
    return str.includes(",") || str.includes('"') || str.includes("\n")
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  return [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
}

export async function exportDeliveryHistoryCsv(filters) {
  const { whereSql, values } = buildHistoryWhere(filters);
  const { rows } = await pool.query(
    `SELECT p.tracking_number AS "trackingNumber", s.name AS "shopName", u.name AS "courierName",
            p.customer_name AS "customerName", p.customer_phone AS "customerPhone",
            p.city, p.amount_to_collect AS "price", p.status, p.updated_at AS "updatedAt"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     LEFT JOIN users u ON u.id = p.assigned_to
     ${whereSql}
     ORDER BY p.updated_at DESC`,
    values
  );

  return toCsv(
    ["Tracking Number", "Shop", "Courier", "Customer", "Phone", "City", "COD Amount", "Status", "Updated At"],
    rows.map((p) => [
      p.trackingNumber,
      p.shopName ?? "",
      p.courierName ?? "",
      p.customerName,
      p.customerPhone,
      p.city,
      Number(p.price).toFixed(2),
      p.status,
      new Date(p.updatedAt).toISOString(),
    ])
  );
}

export async function getShopSettlements({ startDate, endDate }) {
  const conditions = ["p.status = 'DELIVERED'"];
  const values = [];

  if (startDate) {
    values.push(startDate);
    conditions.push(`p.updated_at >= $${values.length}`);
  }
  if (endDate) {
    values.push(endDate);
    conditions.push(`p.updated_at <= $${values.length}`);
  }

  const { rows } = await pool.query(
    `SELECT p.shop_id AS "shopId", s.name AS "shopName", s.phone AS "shopPhone",
            COUNT(*)::int AS "deliveredCount",
            COALESCE(SUM(p.product_price), 0)::float AS "totalProductPrice",
            COALESCE(SUM(p.amount_to_collect) FILTER (WHERE p.payment_method = 'COD'), 0)::float AS "totalCodCollected"
     FROM packages p
     JOIN shops s ON s.id = p.shop_id
     WHERE ${conditions.join(" AND ")}
     GROUP BY p.shop_id, s.name, s.phone
     ORDER BY "totalCodCollected" DESC`,
    values
  );

  return rows.map((row) => ({
    ...row,
    totalProductPrice: Number(Number(row.totalProductPrice || 0).toFixed(2)),
    totalCodCollected: Number(Number(row.totalCodCollected || 0).toFixed(2)),
  }));
}

export async function exportShopSettlementsCsv({ startDate, endDate }) {
  const settlements = await getShopSettlements({ startDate, endDate });
  return toCsv(
    ["Shop ID", "Shop Name", "Shop Phone", "Delivered Packages", "Total Product Price", "Total COD Collected"],
    settlements.map((s) => [
      s.shopId,
      s.shopName,
      s.shopPhone ?? "",
      s.deliveredCount,
      s.totalProductPrice.toFixed(2),
      s.totalCodCollected.toFixed(2),
    ])
  );
}
