import { httpError, parsePositiveInt } from "../../utils/validation.js";

const PACKAGE_STATUSES = ["PICKED_UP", "DELIVERED", "FAILED"];
const FAILURE_REASONS = [
  "CUSTOMER_NOT_ANSWERING",
  "CUSTOMER_NOT_AT_ADDRESS",
  "WRONG_ADDRESS",
  "CUSTOMER_REFUSED",
  "CUSTOMER_POSTPONED",
  "OTHER",
];

export function validatePackageId(rawId) {
  const id = parsePositiveInt(rawId);
  if (!id) throw httpError(400, "Invalid package ID");
  return id;
}

export function validateStatusUpdate(body) {
  const status = body?.status;
  if (!PACKAGE_STATUSES.includes(status)) {
    throw httpError(400, "Status must be PICKED_UP, DELIVERED, or FAILED. Starting a run moves its packages into transit.");
  }
  if (status === "FAILED") {
    const failureReason = body.failureReason;
    if (typeof failureReason !== "string" || !failureReason.trim()) {
      throw httpError(400, "Failure reason is required");
    }
    return { status, failureReason: failureReason.trim() };
  }
  return { status, failureReason: null };
}

export function validateLocation(body) {
  const latitude = Number(body?.latitude);
  const longitude = Number(body?.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw httpError(400, "Invalid latitude");
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw httpError(400, "Invalid longitude");
  }
  return { latitude, longitude };
}

export function validateDeliveryConfirmation(body) {
  const { trackingNumber } = body;
  if (!trackingNumber) {
    throw httpError(400, "trackingNumber is required");
  }
  return { trackingNumber };
}

export function validateFailedDelivery(body) {
  const { trackingNumber, reason } = body;
  if (!trackingNumber) {
    throw httpError(400, "trackingNumber is required");
  }
  if (!reason) {
    throw httpError(400, "failureReason is required");
  }
  if (!FAILURE_REASONS.includes(reason)) {
    throw httpError(400, `Invalid reason. Allowed: ${FAILURE_REASONS.join(", ")}`);
  }
  return { trackingNumber, reason };
}
