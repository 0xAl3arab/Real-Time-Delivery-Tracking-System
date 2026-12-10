import prisma from "../../config/db.js";

const SHOP_SELECT = {
  id: true,
  name: true,
  phone: true,
  address: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

function handleUniqueName(err) {
  if (err.code === "P2002") {
    const error = new Error("A shop with this name already exists");
    error.status = 409;
    throw error;
  }
  throw err;
}

export async function createShop({ name, phone, address }) {
  try {
    return await prisma.shop.create({
      data: { name, phone, address },
      select: SHOP_SELECT,
    });
  } catch (err) {
    handleUniqueName(err);
  }
}

export async function listShops({ isActive, search, page, limit }) {
  const where = {
    ...(isActive !== undefined ? { isActive } : {}),
    ...(search
      ? { name: { contains: search, mode: "insensitive" } }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [shops, total] = await Promise.all([
    prisma.shop.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      select: SHOP_SELECT,
    }),
    prisma.shop.count({ where }),
  ]);

  return {
    shops,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export async function getShopById(id) {
  const shop = await prisma.shop.findUnique({
    where: { id },
    select: SHOP_SELECT,
  });

  if (!shop) {
    const error = new Error("Shop not found");
    error.status = 404;
    throw error;
  }

  return shop;
}

export async function ensureActiveShop(id) {
  const shop = await getShopById(id);
  if (!shop.isActive) {
    const error = new Error("Deactivated shop cannot be used for new packages");
    error.status = 400;
    throw error;
  }
  return shop;
}

export async function updateShop(id, data) {
  await getShopById(id);

  try {
    return await prisma.shop.update({
      where: { id },
      data,
      select: SHOP_SELECT,
    });
  } catch (err) {
    handleUniqueName(err);
  }
}

export async function updateShopStatus(id, isActive) {
  await getShopById(id);

  return prisma.shop.update({
    where: { id },
    data: { isActive },
    select: SHOP_SELECT,
  });
}

export async function deleteShop(id) {
  const shop = await prisma.shop.findUnique({
    where: { id },
    select: {
      id: true,
      _count: { select: { packages: true } },
    },
  });

  if (!shop) {
    const error = new Error("Shop not found");
    error.status = 404;
    throw error;
  }

  if (shop._count.packages > 0) {
    const error = new Error(
      "Cannot delete a shop that has packages. Please deactivate it instead."
    );
    error.status = 409;
    throw error;
  }

  await prisma.shop.delete({ where: { id } });
}
