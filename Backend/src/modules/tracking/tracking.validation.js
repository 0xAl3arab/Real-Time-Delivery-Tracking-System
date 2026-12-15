import { badRequest } from "../../utils/validation.js";

export function validateTrackingNumber(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw badRequest("Tracking number is required");
  }

  return value.trim();
}
