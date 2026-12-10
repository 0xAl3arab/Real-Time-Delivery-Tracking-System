import { isValidEmail, normalizeEmail } from "../../utils/validation.js";

export function validateLoginInput(body) {
  const { email, password } = body || {};

  if (!isValidEmail(email) || typeof password !== "string" || !password) {
    const error = new Error("Valid email and password are required");
    error.status = 400;
    throw error;
  }

  return {
    email: normalizeEmail(email),
    password,
  };
}
