import * as service from "./courier.service.js";
import {
  validateDeliveryConfirmation,
  validateFailedDelivery,
  validateLocation,
  validatePackageId,
  validateStatusUpdate,
} from "./courier.validation.js";

export async function listMyPackages(req, res) {
  const courierId = req.user.id;
  const packages = await service.listCourierPackages(courierId);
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

export async function startRun(req, res) {
  const result = await service.startCourierRun(req.user.id);
  res.json({ trip: result.run, packages: result.packages });
}

export async function getMyRun(req, res) {
  const run = await service.getCourierCurrentRun(req.user.id);
  res.json({ trip: run || null });
}

export async function endRun(req, res) {
  const result = await service.endCourierRun(req.user.id);
  res.json({ trip: result.run });
}

export async function confirmDelivered(req, res) {
  const { trackingNumber } = validateDeliveryConfirmation(req.body);
  const result = await service.confirmDelivered(req.user.id, trackingNumber);
  res.json({ package: result.package, deliveryAttempt: result.deliveryAttempt });
}

export async function reportFailed(req, res) {
  const { trackingNumber, reason } = validateFailedDelivery(req.body);
  const result = await service.reportFailed(req.user.id, trackingNumber, reason);
  res.json({ package: result.package, deliveryAttempt: result.deliveryAttempt });
}
