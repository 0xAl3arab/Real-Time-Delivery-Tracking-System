import bcrypt from "bcryptjs";
import { withTransaction } from "../../config/db.js";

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
}) {
  const passwordHash = await hashPassword(password);

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, phone, role,
                 created_at AS "createdAt",
                 updated_at AS "updatedAt"`,
      [name, email, phone, passwordHash, role]
    );

    const user = rows[0];

    if (createDeliveryProfile) {
      await client.query(
        `INSERT INTO delivery_profiles (user_id, is_active)
         VALUES ($1, TRUE)`,
        [user.id]
      );
    }

    return user;
  });
}

export async function notImplemented() {
  return null;
}
