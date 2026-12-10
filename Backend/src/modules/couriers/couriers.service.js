import prisma from "../../config/db.js";
import { createUserAccount, hashPassword } from "../users/users.service.js";

const ACTIVE_PACKAGE_STATUSES = ["ASSIGNED", "PICKED_UP", "IN_TRANSIT"];

const COURIER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  createdAt: true,
  updatedAt: true,
  deliveryProfile: {
    select: {
      isActive: true,
      latitude: true,
      longitude: true,
      lastLocationAt: true,
    },
  },
};

function formatCourier(user) {
  const profile = user.deliveryProfile;
  const latitude = profile?.latitude ?? null;
  const longitude = profile?.longitude ?? null;
  const lastLocationAt = profile?.lastLocationAt ?? null;
  const locationStatus =
    latitude !== null && longitude !== null ? "AVAILABLE" : "UNAVAILABLE";

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: profile?.isActive ?? true,
    latitude,
    longitude,
    lastLocationAt,
    locationStatus,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function handleUniqueConstraint(err) {
  if (err.code === "P2002") {
    const target = err.meta?.target;
    const isPhone = Array.isArray(target)
      ? target.includes("phone")
      : String(target || "").includes("phone");

    const error = new Error(
      isPhone ? "Phone is already registered" : "Email is already registered"
    );
    error.status = 409;
    throw error;
  }
  throw err;
}

async function ensureCourierExists(id) {
  const existing = await prisma.user.findFirst({
    where: { id, role: "DELIVERY" },
    select: { id: true },
  });

  if (!existing) {
    const error = new Error("Courier not found");
    error.status = 404;
    throw error;
  }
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
      select: COURIER_SELECT,
    });

    return formatCourier(user);
  } catch (err) {
    handleUniqueConstraint(err);
  }
}

export async function listCouriers({ isActive }) {
  const where = {
    role: "DELIVERY",
    ...(isActive !== undefined
      ? { deliveryProfile: { is: { isActive } } }
      : {}),
  };

  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: COURIER_SELECT,
  });

  return users.map(formatCourier);
}

export async function getCourierById(id) {
  const user = await prisma.user.findFirst({
    where: { id, role: "DELIVERY" },
    select: COURIER_SELECT,
  });

  if (!user) {
    const error = new Error("Courier not found");
    error.status = 404;
    throw error;
  }

  return formatCourier(user);
}

export async function updateCourier(id, data) {
  await ensureCourierExists(id);

  try {
    const updated = await prisma.user.update({
      where: { id },
      data,
      select: COURIER_SELECT,
    });

    return formatCourier(updated);
  } catch (err) {
    handleUniqueConstraint(err);
  }
}

export async function updateCourierStatus(id, isActive) {
  await ensureCourierExists(id);

  if (!isActive) {
    const activeCount = await prisma.package.count({
      where: {
        driverId: id,
        status: { in: ACTIVE_PACKAGE_STATUSES },
      },
    });

    if (activeCount > 0) {
      const error = new Error(
        `Cannot deactivate courier with ${activeCount} active package(s) in ASSIGNED, PICKED_UP, or IN_TRANSIT`
      );
      error.status = 409;
      throw error;
    }
  }

  await prisma.deliveryProfile.upsert({
    where: { userId: id },
    update: { isActive },
    create: { userId: id, isActive },
  });

  return getCourierById(id);
}

export async function getCourierMonitoring() {
  const [couriers, groupedCounts] = await Promise.all([
    prisma.user.findMany({
      where: { role: "DELIVERY" },
      orderBy: { name: "asc" },
      select: COURIER_SELECT,
    }),
    prisma.package.groupBy({
      by: ["driverId", "status"],
      where: { driverId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const countsByDriver = new Map();
  for (const row of groupedCounts) {
    if (!countsByDriver.has(row.driverId)) {
      countsByDriver.set(row.driverId, {
        activePackagesCount: 0,
        statusCounts: {},
      });
    }
    const entry = countsByDriver.get(row.driverId);
    const count = row._count._all;
    entry.statusCounts[row.status] = count;
    if (ACTIVE_PACKAGE_STATUSES.includes(row.status)) {
      entry.activePackagesCount += count;
    }
  }

  return couriers.map((courier) => {
    const formatted = formatCourier(courier);
    const summary = countsByDriver.get(courier.id) || {
      activePackagesCount: 0,
      statusCounts: {},
    };

    return {
      ...formatted,
      activePackagesCount: summary.activePackagesCount,
      statusCounts: summary.statusCounts,
    };
  });
}

export async function getCourierActivePackages(id) {
  await ensureCourierExists(id);

  return prisma.package.findMany({
    where: {
      driverId: id,
      status: { in: ACTIVE_PACKAGE_STATUSES },
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      trackingNumber: true,
      customerName: true,
      customerPhone: true,
      address: true,
      city: true,
      weightKg: true,
      amountToCollect: true,
      status: true,
      updatedAt: true,
      shop: {
        select: { id: true, name: true },
      },
    },
  });
}

export async function resetCourierPassword(id, password) {
  await ensureCourierExists(id);

  const passwordHash = await hashPassword(password);
  await prisma.user.update({
    where: { id },
    data: { passwordHash },
  });
}
