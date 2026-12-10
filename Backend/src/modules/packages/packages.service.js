import crypto from "crypto";
import prisma from "../../config/db.js";
import { ensureActiveShop } from "../shops/shops.service.js";

const PACKAGE_SELECT = {
  id: true,
  trackingNumber: true,
  shopId: true,
  customerName: true,
  customerPhone: true,
  address: true,
  city: true,
  latitude: true,
  longitude: true,
  description: true,
  weightKg: true,
  productPrice: true,
  paymentMethod: true,
  amountToCollect: true,
  status: true,
  driverId: true,
  createdAt: true,
  updatedAt: true,
};

const SHOP_SUMMARY_SELECT = {
  id: true,
  name: true,
  phone: true,
  address: true,
  isActive: true,
};

function generateTrackingNumber() {
  return `DLV-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function isTrackingCollision(err) {
  if (err.code !== "P2002") return false;
  const target = err.meta?.target;
  return Array.isArray(target)
    ? target.includes("tracking_number") || target.includes("trackingNumber")
    : String(target || "").includes("tracking");
}

export async function createPackage(input) {
  await ensureActiveShop(input.shopId);

  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const trackingNumber = generateTrackingNumber();

    try {
      return await prisma.package.create({
        data: {
          ...input,
          trackingNumber,
          status: "RECEIVED",
        },
        select: {
          ...PACKAGE_SELECT,
          shop: { select: SHOP_SUMMARY_SELECT },
        },
      });
    } catch (err) {
      if (isTrackingCollision(err) && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }

  throw new Error("Failed to generate a unique tracking number");
}

export async function listPackages({ status, shopId, city, search, page, limit }) {
  const where = {
    ...(status ? { status } : {}),
    ...(shopId ? { shopId } : {}),
    ...(city ? { city: { contains: city, mode: "insensitive" } } : {}),
    ...(search
      ? {
          OR: [
            { trackingNumber: { contains: search, mode: "insensitive" } },
            { customerName: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [packages, total] = await Promise.all([
    prisma.package.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: {
        ...PACKAGE_SELECT,
        shop: { select: SHOP_SUMMARY_SELECT },
      },
    }),
    prisma.package.count({ where }),
  ]);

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

export async function getPackageById(id) {
  const pkg = await prisma.package.findUnique({
    where: { id },
    select: {
      ...PACKAGE_SELECT,
      shop: { select: SHOP_SUMMARY_SELECT },
    },
  });

  if (!pkg) {
    const error = new Error("Package not found");
    error.status = 404;
    throw error;
  }

  return pkg;
}

export async function getPackageByTrackingNumber(trackingNumber) {
  const pkg = await prisma.package.findUnique({
    where: { trackingNumber },
    select: {
      ...PACKAGE_SELECT,
      shop: { select: SHOP_SUMMARY_SELECT },
    },
  });

  if (!pkg) {
    const error = new Error("Package not found");
    error.status = 404;
    throw error;
  }

  return pkg;
}

export async function updatePackage(id, data) {
  const existing = await getPackageById(id);

  if (existing.status !== "RECEIVED") {
    const error = new Error("Package can only be updated while status is RECEIVED");
    error.status = 409;
    throw error;
  }

  return prisma.package.update({
    where: { id },
    data,
    select: {
      ...PACKAGE_SELECT,
      shop: { select: SHOP_SUMMARY_SELECT },
    },
  });
}

export async function deletePackage(id) {
  const existing = await getPackageById(id);

  if (existing.status !== "RECEIVED") {
    const error = new Error("Package can only be deleted while status is RECEIVED");
    error.status = 409;
    throw error;
  }

  await prisma.package.delete({ where: { id } });
}

export async function listFailedPackages({ shopId, courierId, city, page, limit }) {
  const where = {
    status: "FAILED",
    ...(shopId ? { shopId } : {}),
    ...(courierId ? { driverId: courierId } : {}),
    ...(city ? { city: { contains: city, mode: "insensitive" } } : {}),
  };

  const skip = (page - 1) * limit;

  const [rows, total] = await Promise.all([
    prisma.package.findMany({
      where,
      skip,
      take: limit,
      orderBy: { updatedAt: "desc" },
      select: {
        ...PACKAGE_SELECT,
        shop: { select: SHOP_SUMMARY_SELECT },
        driver: {
          select: { id: true, name: true, email: true, phone: true },
        },
        _count: {
          select: { deliveryAttempts: true },
        },
        deliveryAttempts: {
          where: { result: "FAILED" },
          orderBy: { attemptedAt: "desc" },
          take: 1,
          select: {
            failureReason: true,
            attemptedAt: true,
          },
        },
      },
    }),
    prisma.package.count({ where }),
  ]);

  const packages = rows.map(({ _count, deliveryAttempts, driver, ...pkg }) => ({
    ...pkg,
    courier: driver,
    attemptCount: _count.deliveryAttempts,
    latestFailureReason: deliveryAttempts[0]?.failureReason ?? null,
    lastAttemptedAt: deliveryAttempts[0]?.attemptedAt ?? null,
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

export async function retryFailedPackage(id) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.package.findUnique({
      where: { id },
      select: { id: true, status: true },
    });

    if (!existing) {
      const error = new Error("Package not found");
      error.status = 404;
      throw error;
    }

    if (existing.status !== "FAILED") {
      const error = new Error("Only FAILED packages can be retried");
      error.status = 409;
      throw error;
    }

    return tx.package.update({
      where: { id },
      data: {
        status: "RECEIVED",
        driverId: null,
      },
      select: {
        ...PACKAGE_SELECT,
        shop: { select: SHOP_SUMMARY_SELECT },
      },
    });
  });
}

export async function returnFailedPackage(id) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.package.findUnique({
      where: { id },
      select: { id: true, status: true },
    });

    if (!existing) {
      const error = new Error("Package not found");
      error.status = 404;
      throw error;
    }

    if (existing.status !== "FAILED") {
      const error = new Error("Only FAILED packages can be returned to the shop");
      error.status = 409;
      throw error;
    }

    return tx.package.update({
      where: { id },
      data: {
        status: "RETURNED",
      },
      select: {
        ...PACKAGE_SELECT,
        shop: { select: SHOP_SUMMARY_SELECT },
      },
    });
  });
}

export async function getPackageHistory(id) {
  const pkg = await prisma.package.findUnique({
    where: { id },
    select: {
      id: true,
      trackingNumber: true,
      status: true,
    },
  });

  if (!pkg) {
    const error = new Error("Package not found");
    error.status = 404;
    throw error;
  }

  const attempts = await prisma.deliveryAttempt.findMany({
    where: { packageId: id },
    orderBy: { attemptedAt: "desc" },
    select: {
      id: true,
      result: true,
      failureReason: true,
      attemptedAt: true,
      driver: {
        select: { id: true, name: true, email: true, phone: true },
      },
    },
  });

  return {
    package: pkg,
    attempts: attempts.map(({ driver, ...attempt }) => ({
      ...attempt,
      courier: driver,
    })),
  };
}
