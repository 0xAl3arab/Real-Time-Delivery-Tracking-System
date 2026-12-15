const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function httpError(status, message, details) {
  const error = new Error(message);
  error.status = status;
  if (details) error.details = details;
  return error;
}

export function badRequest(message) {
  return httpError(400, message);
}

export function isValidEmail(email) {
  return typeof email === "string" && EMAIL_REGEX.test(email.trim());
}

export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

export function isStrongPassword(password) {
  return typeof password === "string" && password.length >= 8;
}

export function parsePositiveInt(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

export function parsePagination(page, limit) {
  const pageNumber = page === undefined ? 1 : parsePositiveInt(page);
  if (!pageNumber) throw badRequest("page must be a positive integer");

  const pageSize = limit === undefined ? 10 : parsePositiveInt(limit);
  if (!pageSize || pageSize > 100) {
    throw badRequest("limit must be an integer between 1 and 100");
  }

  return { page: pageNumber, limit: pageSize };
}
