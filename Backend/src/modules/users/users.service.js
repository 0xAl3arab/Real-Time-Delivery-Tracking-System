import bcrypt from "bcryptjs";
import prisma from "../../config/db.js";

const SALT_ROUNDS = 10;

export function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function createUserAccount({
  name,
  email,
  phone = null,
  password,
  role,
  createDeliveryProfile = false,
  select,
}) {
  const passwordHash = await hashPassword(password);

  return prisma.user.create({
    data: {
      name,
      email,
      phone,
      passwordHash,
      role,
      ...(createDeliveryProfile
        ? { deliveryProfile: { create: { isActive: true } } }
        : {}),
    },
    select,
  });
}

export async function notImplemented() {
  return null;
}
