import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../../config/db.js";

export async function loginWithCredentials({ email, password }) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      passwordHash: true,
      role: true,
      createdAt: true,
      deliveryProfile: {
        select: { isActive: true },
      },
    },
  });

  if (!user) {
    const error = new Error("Invalid email or password");
    error.status = 401;
    throw error;
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    const error = new Error("Invalid email or password");
    error.status = 401;
    throw error;
  }

  const isActive = user.deliveryProfile?.isActive ?? true;
  if (!isActive) {
    const error = new Error("Account is deactivated");
    error.status = 403;
    throw error;
  }

  const token = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
  );

  const { passwordHash: _, deliveryProfile: __, ...userFields } = user;
  return { user: { ...userFields, isActive }, token };
}
