import { httpError, parsePositiveInt } from "../../utils/validation.js";

const PACKAGE_STATUSES = new Set(["PICKED_UP", "DELIVERED", "FAILED"]);

export function validatePackageId(rawId) {
  const id = parsePositiveInt(rawId);
  if (!id) throw httpError(400, "Invalid package ID");
  return id;
}

export function validateStatusUpdate(body) {
  const status = body?.status;
  if (!PACKAGE_STATUSES.has(status)) {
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
