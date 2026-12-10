import readline from "readline/promises";
import { stdin as input, stdout as output } from "process";
import "../config/env.js";
import prisma from "../config/db.js";
import { createUserAccount } from "../modules/users/users.service.js";
import {
  isStrongPassword,
  isValidEmail,
  normalizeEmail,
} from "../utils/validation.js";

async function createInitialAdmin() {
  const rl = readline.createInterface({ input, output });

  try {
    const existingAdmin = await prisma.user.findFirst({
      where: { role: "ADMIN" },
      select: { id: true, email: true },
    });

    if (existingAdmin) {
      console.log(
        `An admin account already exists (${existingAdmin.email}). Aborting.`
      );
      return;
    }

    const name =
      process.env.ADMIN_NAME || (await rl.question("Admin name: "));
    const email =
      process.env.ADMIN_EMAIL || (await rl.question("Admin email: "));
    const password =
      process.env.ADMIN_PASSWORD ||
      (await rl.question("Admin password (min 8 chars): "));

    if (!name.trim()) {
      throw new Error("Admin name is required.");
    }
    if (!isValidEmail(email)) {
      throw new Error("A valid admin email is required.");
    }
    if (!isStrongPassword(password)) {
      throw new Error("Password must be at least 8 characters long.");
    }

    const admin = await createUserAccount({
      name: name.trim(),
      email: normalizeEmail(email),
      password,
      role: "ADMIN",
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    console.log("Initial admin account created:", admin);
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

createInitialAdmin().catch((err) => {
  console.error("Failed to create initial admin:", err.message);
  process.exit(1);
});
