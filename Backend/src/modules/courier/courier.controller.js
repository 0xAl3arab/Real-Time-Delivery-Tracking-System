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

export async function startTrip(req, res) {
  const result = await service.startCourierTrip(req.user.id);
  res.json({ trip: result.trip, packages: result.packages });
}

export async function getMyTrip(req, res) {
  const trip = await service.getCourierActiveTrip(req.user.id);
  res.json({ trip: trip || null });
}

export async function endTrip(req, res) {
  const result = await service.endCourierTrip(req.user.id);
  res.json({ trip: result.trip });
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
