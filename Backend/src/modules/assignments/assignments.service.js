import prisma from "../../config/db.js";

const ASSIGNMENT_PACKAGE_SELECT = {
  id: true,
  trackingNumber: true,
  shopId: true,
  customerName: true,
  customerPhone: true,
  address: true,
  city: true,
  latitude: true,
  longitude: true,
  weightKg: true,
  amountToCollect: true,
  status: true,
  driverId: true,
  createdAt: true,
  updatedAt: true,
  shop: {
    select: {
      id: true,
      name: true,
    },
  },
};

async function ensureActiveCourier(tx, courierId) {
  const courier = await tx.user.findFirst({
    where: { id: courierId, role: "DELIVERY" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      deliveryProfile: {
        select: { isActive: true },
      },
    },
  });

  if (!courier) {
    const error = new Error("Courier not found");
    error.status = 404;
    throw error;
  }

  const isActive = courier.deliveryProfile?.isActive ?? true;
  if (!isActive) {
    const error = new Error("Deactivated courier cannot receive packages");
    error.status = 400;
    throw error;
  }

  return courier;
}

async function validateBatchPackages(tx, packageIds, requiredStatus) {
  const packages = await tx.package.findMany({
    where: { id: { in: packageIds } },
    select: { id: true, trackingNumber: true, status: true },
  });

  const byId = new Map(packages.map((pkg) => [pkg.id, pkg]));
  const failures = [];

  for (const id of packageIds) {
    const pkg = byId.get(id);
    if (!pkg) {
      failures.push({
        packageId: id,
        reason: "Package not found",
        statusCode: 404,
      });
    } else if (pkg.status !== requiredStatus) {
      failures.push({
        packageId: id,
        trackingNumber: pkg.trackingNumber,
        reason: `Package status is ${pkg.status}; expected ${requiredStatus}`,
        statusCode: 409,
      });
    }
  }

  if (failures.length > 0) {
    const hasConflict = failures.some((f) => f.statusCode === 409);
    const error = new Error(
      "Assignment operation failed because one or more packages are invalid"
    );
    error.status = hasConflict ? 409 : 404;
    error.details = {
      failures: failures.map(({ statusCode: _, ...rest }) => rest),
    };
    throw error;
  }
}

export async function listUnassignedPackages({ shopId, city, page, limit }) {
  const where = {
    status: "RECEIVED",
    ...(shopId ? { shopId } : {}),
    ...(city ? { city: { contains: city, mode: "insensitive" } } : {}),
  };

  const skip = (page - 1) * limit;

  const [packages, total] = await Promise.all([
    prisma.package.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "asc" },
      select: ASSIGNMENT_PACKAGE_SELECT,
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

export async function assignPackages({ courierId, packageIds }) {
  return prisma.$transaction(async (tx) => {
    await ensureActiveCourier(tx, courierId);
    await validateBatchPackages(tx, packageIds, "RECEIVED");

    await tx.package.updateMany({
      where: { id: { in: packageIds } },
      data: { driverId: courierId, status: "ASSIGNED" },
    });

    return tx.package.findMany({
      where: { id: { in: packageIds } },
      orderBy: { id: "asc" },
      select: ASSIGNMENT_PACKAGE_SELECT,
    });
  });
}

export async function unassignPackages({ packageIds }) {
  return prisma.$transaction(async (tx) => {
    await validateBatchPackages(tx, packageIds, "ASSIGNED");

    await tx.package.updateMany({
      where: { id: { in: packageIds } },
      data: { driverId: null, status: "RECEIVED" },
    });

    return tx.package.findMany({
      where: { id: { in: packageIds } },
      orderBy: { id: "asc" },
      select: ASSIGNMENT_PACKAGE_SELECT,
    });
  });
}

export async function reassignPackages({ courierId, packageIds }) {
  return prisma.$transaction(async (tx) => {
    await ensureActiveCourier(tx, courierId);
    await validateBatchPackages(tx, packageIds, "ASSIGNED");

    await tx.package.updateMany({
      where: { id: { in: packageIds } },
      data: { driverId: courierId },
    });

    return tx.package.findMany({
      where: { id: { in: packageIds } },
      orderBy: { id: "asc" },
      select: ASSIGNMENT_PACKAGE_SELECT,
    });
  });
}

export async function listCourierPackages({ courierId, status }) {
  const courier = await prisma.user.findFirst({
    where: { id: courierId, role: "DELIVERY" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      deliveryProfile: { select: { isActive: true } },
    },
  });

  if (!courier) {
    const error = new Error("Courier not found");
    error.status = 404;
    throw error;
  }

  const packages = await prisma.package.findMany({
    where: {
      driverId: courierId,
      ...(status ? { status } : {}),
    },
    orderBy: { updatedAt: "desc" },
    select: ASSIGNMENT_PACKAGE_SELECT,
  });

  return {
    courier: {
      id: courier.id,
      name: courier.name,
      email: courier.email,
      phone: courier.phone,
      isActive: courier.deliveryProfile?.isActive ?? true,
    },
    packages,
  };
}
