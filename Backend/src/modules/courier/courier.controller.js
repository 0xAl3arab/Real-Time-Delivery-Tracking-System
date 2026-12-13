import * as service from "./courier.service.js";
import { validatePackageId, validateStatusUpdate, validateLocation } from "./courier.validation.js";

export async function listMyPackages(req, res) {
  const courierId = req.user.id;
  const { status } = req.query;
  const filters = status ? { status } : {};
  const packages = await service.listCourierPackages(courierId, filters);
  res.json({ packages });
}

export async function getMyPackage(req, res) {
  const id = validatePackageId(req.params.id);
  const pkg = await service.getPackageByTrackingNumberOrId(req.user.id, id);
  if (!pkg) {
    return res.status(404).json({ error: "Package not found or not assigned to you" });
  }
  res.json({ package: pkg });
}

export async function updatePackageStatus(req, res) {
  const id = validatePackageId(req.params.id);
  const input = validateStatusUpdate(req.body);
  const pkg = await service.updatePackageStatus(req.user.id, id, input);
  res.json({ package: pkg });
}

export async function updateLocation(req, res) {
  const input = validateLocation(req.body);
  const location = await service.updateCourierLocation(req.user.id, input);
  res.json(location);
}

export async function listMyHistory(req, res) {
  const attempts = await service.listCourierHistory(req.user.id);
  res.json({ attempts });
}

export async function startTrip(req, res) {
  const result = await service.startCourierTrip(req.user.id);
  if (result.error) {
    return res.status(409).json({ error: result.error });
  }
  res.json({ trip: result.trip, packages: result.packets });
}

export async function getMyTrip(req, res) {
  const trip = await service.getCourierActiveTrip(req.user.id);
  if (!trip) {
    return res.status(404).json({ error: "No active trip found" });
  }
  res.json({ trip });
}

export async function endTrip(req, res) {
  const result = await service.endCourierTrip(req.user.id);
  if (result.error) {
    return res.status(409).json({ error: result.error });
  }
  res.json({ trip: result.trip });
}

export async function confirmDelivered(req, res) {
  const { trackingNumber } = req.body;
  if (!trackingNumber) {
    return res.status(400).json({ error: "trackingNumber is required" });
  }
  const result = await service.confirmDelivered(req.user.id, trackingNumber);
  if (result.error) {
    return res.status(409).json({ error: result.error });
  }
  res.json({ package: result.package, deliveryAttempt: result.deliveryAttempt });
}

export async function reportFailed(req, res) {
  const { trackingNumber, reason } = req.body;
  if (!trackingNumber) {
    return res.status(400).json({ error: "trackingNumber is required" });
  }
  if (!reason) {
    return res.status(400).json({ error: "failureReason is required" });
  }
  const allowedReasons = ["CUSTOMER_NOT_ANSWERING", "CUSTOMER_NOT_AT_ADDRESS", "WRONG_ADDRESS", "CUSTOMER_REFUSED", "CUSTOMER_POSTPONED", "OTHER"];
  if (!allowedReasons.includes(reason)) {
    return res.status(400).json({ error: `Invalid reason. Allowed: ${allowedReasons.join(", ")}` });
  }
  const result = await service.reportFailed(req.user.id, trackingNumber, reason);
  if (result.error) {
    return res.status(409).json({ error: result.error });
  }
  res.json({ package: result.package, deliveryAttempt: result.deliveryAttempt });
}