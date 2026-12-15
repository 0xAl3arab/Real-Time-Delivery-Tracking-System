import { badRequest, isValidEmail, normalizeEmail } from "../../utils/validation.js";

export function validateLoginInput(body) {
  const { email, password } = body || {};

  if (!isValidEmail(email) || typeof password !== "string" || !password) {
    throw badRequest("Valid email and password are required");
  }

  return {
    email: normalizeEmail(email),
    password,
  };
}
