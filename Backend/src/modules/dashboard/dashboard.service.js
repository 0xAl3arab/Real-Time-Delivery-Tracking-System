import prisma from "../../config/db.js";

const HISTORY_STATUSES = ["DELIVERED", "FAILED", "RETURNED"];

function buildUpdatedAtRange(startDate, endDate) {
  if (!startDate && !endDate) return undefined;
  return {
    ...(startDate ? { gte: startDate } : {}),
    ...(endDate ? { lte: endDate } : {}),
  };
}

export async function getDeliveryHistory({
  startDate,
  endDate,
  courierId,
  shopId,
  status,
  page,
  limit,
}) {
  const updatedAtRange = buildUpdatedAtRange(startDate, endDate);

  const where = {
    status: status ? status : { in: HISTORY_STATUSES },
    ...(courierId ? { driverId: courierId } : {}),
    ...(shopId ? { shopId } : {}),
    ...(updatedAtRange ? { updatedAt: updatedAtRange } : {}),
  };

  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.package.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        trackingNumber: true,
        customerName: true,
        customerPhone: true,
        address: true,
        city: true,
        amountToCollect: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        shop: {
          select: { id: true, name: true },
        },
        driver: {
          select: { id: true, name: true, email: true, phone: true },
        },
        deliveryAttempts: {
          orderBy: { attemptedAt: "desc" },
          take: 1,
          select: {
            result: true,
            failureReason: true,
            attemptedAt: true,
          },
        },
      },
    }),
    prisma.package.count({ where }),
  ]);

  const packages = rows.map(({ driver, deliveryAttempts, ...pkg }) => ({
    ...pkg,
    courier: driver,
    lastAttempt: deliveryAttempts[0] ?? null,
  }));

  return {
    packages,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getStatistics({ startDate, endDate }) {
  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const endOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
  );

  const rangeFilter = buildUpdatedAtRange(startDate, endDate);

  const [
    statusGroups,
    deliveredToday,
    failedToday,
    rangeOutcomeGroups,
    courierOutcomeGroups,
    courierCashGroups,
  ] = await Promise.all([
    prisma.package.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.package.count({
      where: {
        status: "DELIVERED",
        updatedAt: { gte: startOfToday, lte: endOfToday },
      },
    }),
    prisma.package.count({
      where: {
        status: "FAILED",
        updatedAt: { gte: startOfToday, lte: endOfToday },
      },
    }),
    prisma.package.groupBy({
      by: ["status"],
      where: {
        status: { in: ["DELIVERED", "FAILED"] },
        ...(rangeFilter ? { updatedAt: rangeFilter } : {}),
      },
      _count: { _all: true },
    }),
    prisma.package.groupBy({
      by: ["driverId", "status"],
      where: {
        driverId: { not: null },
        status: { in: ["DELIVERED", "FAILED"] },
        ...(rangeFilter ? { updatedAt: rangeFilter } : {}),
      },
      _count: { _all: true },
    }),
    prisma.package.groupBy({
      by: ["driverId"],
      where: {
        driverId: { not: null },
        status: "DELIVERED",
        ...(rangeFilter ? { updatedAt: rangeFilter } : {}),
      },
      _sum: { amountToCollect: true },
    }),
  ]);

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

  for (const row of statusGroups) {
    totalByStatus[row.status] = row._count._all;
    totalPackages += row._count._all;
  }

  let rangeDelivered = 0;
  let rangeFailed = 0;
  for (const row of rangeOutcomeGroups) {
    if (row.status === "DELIVERED") rangeDelivered = row._count._all;
    if (row.status === "FAILED") rangeFailed = row._count._all;
  }

  const totalOutcomes = rangeDelivered + rangeFailed;
  const successRatePercent =
    totalOutcomes > 0
      ? Number(((rangeDelivered / totalOutcomes) * 100).toFixed(2))
      : 0;

  const courierIds = [...new Set(courierOutcomeGroups.map((r) => r.driverId))];
  const couriers =
    courierIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: courierIds } },
          select: { id: true, name: true, email: true },
        })
      : [];

  const courierMap = new Map(couriers.map((c) => [c.id, c]));
  const cashByCourier = new Map(
    courierCashGroups.map((r) => [
      r.driverId,
      Number(r._sum.amountToCollect || 0),
    ])
  );
  let totalCashCollected = 0;
  for (const amount of cashByCourier.values()) {
    totalCashCollected += amount;
  }

  const perCourierMap = new Map();

  for (const row of courierOutcomeGroups) {
    if (!perCourierMap.has(row.driverId)) {
      const info = courierMap.get(row.driverId);
      perCourierMap.set(row.driverId, {
        courierId: row.driverId,
        name: info?.name ?? "Unknown",
        email: info?.email ?? null,
        deliveredCount: 0,
        failedCount: 0,
        totalCount: 0,
        cashCollected: cashByCourier.get(row.driverId) ?? 0,
      });
    }
    const entry = perCourierMap.get(row.driverId);
    const count = row._count._all;
    if (row.status === "DELIVERED") entry.deliveredCount += count;
    if (row.status === "FAILED") entry.failedCount += count;
    entry.totalCount += count;
  }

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
    deliveriesPerCourier: [...perCourierMap.values()],
  };
}

export async function getCashSummary({ startDate, endDate, courierId }) {
  const rangeFilter = buildUpdatedAtRange(startDate, endDate);

  const groups = await prisma.package.groupBy({
    by: ["driverId"],
    where: {
      driverId: courierId ? courierId : { not: null },
      status: "DELIVERED",
      ...(rangeFilter ? { updatedAt: rangeFilter } : {}),
    },
    _count: { _all: true },
    _sum: { amountToCollect: true },
  });

  const driverIds = groups.map((g) => g.driverId);
  const couriers =
    driverIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: driverIds } },
          select: { id: true, name: true, email: true, phone: true },
        })
      : [];

  const courierMap = new Map(couriers.map((c) => [c.id, c]));

  let totalCashCollected = 0;
  const rows = groups.map((g) => {
    const info = courierMap.get(g.driverId);
    const cash = Number(g._sum.amountToCollect || 0);
    totalCashCollected += cash;

    return {
      courierId: g.driverId,
      name: info?.name ?? "Unknown",
      email: info?.email ?? null,
      phone: info?.phone ?? null,
      deliveredCount: g._count._all,
      cashCollected: Number(cash.toFixed(2)),
    };
  });

  rows.sort((a, b) => b.cashCollected - a.cashCollected);

  return {
    totalCashCollected: Number(totalCashCollected.toFixed(2)),
    couriers: rows,
  };
}

function escapeCsv(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers, rows) {
  const headerLine = headers.map(escapeCsv).join(",");
  const dataLines = rows.map((row) => row.map(escapeCsv).join(","));
  return [headerLine, ...dataLines].join("\n");
}

export async function exportDeliveryHistoryCsv({
  startDate,
  endDate,
  courierId,
  shopId,
  status,
}) {
  const updatedAtRange = buildUpdatedAtRange(startDate, endDate);

  const where = {
    status: status ? status : { in: HISTORY_STATUSES },
    ...(courierId ? { driverId: courierId } : {}),
    ...(shopId ? { shopId } : {}),
    ...(updatedAtRange ? { updatedAt: updatedAtRange } : {}),
  };

  const rows = await prisma.package.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: {
      trackingNumber: true,
      customerName: true,
      customerPhone: true,
      city: true,
      amountToCollect: true,
      status: true,
      updatedAt: true,
      shop: { select: { name: true } },
      driver: { select: { name: true } },
    },
  });

  const headers = [
    "Tracking Number",
    "Shop",
    "Courier",
    "Customer",
    "Phone",
    "City",
    "COD Amount",
    "Status",
    "Updated At",
  ];

  const csvRows = rows.map((pkg) => [
    pkg.trackingNumber,
    pkg.shop?.name ?? "",
    pkg.driver?.name ?? "",
    pkg.customerName,
    pkg.customerPhone,
    pkg.city,
    Number(pkg.amountToCollect).toFixed(2),
    pkg.status,
    pkg.updatedAt.toISOString(),
  ]);

  return toCsv(headers, csvRows);
}

export async function getShopSettlements({ startDate, endDate }) {
  const rangeFilter = buildUpdatedAtRange(startDate, endDate);

  const groups = await prisma.package.groupBy({
    by: ["shopId"],
    where: {
      status: "DELIVERED",
      ...(rangeFilter ? { updatedAt: rangeFilter } : {}),
    },
    _count: { _all: true },
    _sum: {
      amountToCollect: true,
      productPrice: true,
    },
  });

  const shopIds = groups.map((g) => g.shopId);
  const shops =
    shopIds.length > 0
      ? await prisma.shop.findMany({
          where: { id: { in: shopIds } },
          select: { id: true, name: true, phone: true },
        })
      : [];

  const shopMap = new Map(shops.map((s) => [s.id, s]));

  return groups
    .map((g) => {
      const shop = shopMap.get(g.shopId);
      return {
        shopId: g.shopId,
        shopName: shop?.name ?? "Unknown",
        shopPhone: shop?.phone ?? null,
        deliveredCount: g._count._all,
        totalProductPrice: Number(Number(g._sum.productPrice || 0).toFixed(2)),
        totalCodCollected: Number(Number(g._sum.amountToCollect || 0).toFixed(2)),
      };
    })
    .sort((a, b) => b.totalCodCollected - a.totalCodCollected);
}

export async function exportShopSettlementsCsv({ startDate, endDate }) {
  const settlements = await getShopSettlements({ startDate, endDate });

  const headers = [
    "Shop ID",
    "Shop Name",
    "Shop Phone",
    "Delivered Packages",
    "Total Product Price",
    "Total COD Collected",
  ];

  const csvRows = settlements.map((s) => [
    s.shopId,
    s.shopName,
    s.shopPhone ?? "",
    s.deliveredCount,
    s.totalProductPrice.toFixed(2),
    s.totalCodCollected.toFixed(2),
  ]);

  return toCsv(headers, csvRows);
}
