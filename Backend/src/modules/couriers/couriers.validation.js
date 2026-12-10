import {
  isStrongPassword,
  isValidEmail,
  normalizeEmail,
  parsePositiveInt,
} from "../../utils/validation.js";

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

export function validateCourierId(rawId) {
  const id = parsePositiveInt(rawId);
  if (!id) {
    throw badRequest("Invalid courier ID");
  }
  return id;
}

export function validateListCouriersQuery(query) {
  const { isActive } = query || {};

  if (isActive === undefined) {
    return { isActive: undefined };
  }

  if (isActive !== "true" && isActive !== "false") {
    throw badRequest("isActive filter must be 'true' or 'false'");
  }

  return { isActive: isActive === "true" };
}

export function validateCreateCourier(body) {
  const { name, email, phone, password } = body || {};

  if (typeof name !== "string" || !name.trim()) {
    throw badRequest("Name is required");
  }

  if (!isValidEmail(email)) {
    throw badRequest("Valid email is required");
  }

  if (phone !== undefined && phone !== null && typeof phone !== "string") {
    throw badRequest("Phone must be a string");
  }

  if (!isStrongPassword(password)) {
    throw badRequest("Password must be at least 8 characters long");
  }

  return {
    name: name.trim(),
    email: normalizeEmail(email),
    phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
    password,
  };
}

export function validateUpdateCourier(body) {
  const { name, phone } = body || {};
  const data = {};

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      throw badRequest("Name cannot be empty");
    }
    data.name = name.trim();
  }

  if (phone !== undefined) {
    if (phone !== null && typeof phone !== "string") {
      throw badRequest("Phone must be a string or null");
    }
    data.phone = typeof phone === "string" && phone.trim() ? phone.trim() : null;
  }

  if (Object.keys(data).length === 0) {
    throw badRequest("At least one of name or phone must be provided");
  }

  return data;
}

export function validateUpdateStatus(body) {
  const { isActive } = body || {};

  if (typeof isActive !== "boolean") {
    throw badRequest("isActive must be a boolean");
  }

  return { isActive };
}

export function validateResetPassword(body) {
  const { password } = body || {};

  if (!isStrongPassword(password)) {
    throw badRequest("Password must be at least 8 characters long");
  }

  return { password };
}
