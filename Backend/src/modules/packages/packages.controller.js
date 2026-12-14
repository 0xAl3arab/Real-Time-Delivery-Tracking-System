import * as packagesService from "./packages.service.js";
import {
  validateCreatePackage,
  validateFailedPackagesQuery,
  validateListPackagesQuery,
  validatePackageId,
  validatePackageCoordinates,
  validateTrackingNumber,
  validateUpdatePackage,
} from "./packages.validation.js";

export async function createPackage(req, res) {
  const input = validateCreatePackage(req.body);
  const pkg = await packagesService.createPackage(input);
  res.status(201).json({ package: pkg });
}

export async function listPackages(req, res) {
  const filters = validateListPackagesQuery(req.query);
  const result = await packagesService.listPackages(filters);
  res.json(result);
}

export async function getPackage(req, res) {
  const id = validatePackageId(req.params.id);
  const pkg = await packagesService.getPackageById(id);
  res.json({ package: pkg });
}

export async function getPackageByTracking(req, res) {
  const trackingNumber = validateTrackingNumber(req.params.trackingNumber);
  const pkg = await packagesService.getPackageByTrackingNumber(trackingNumber);
  res.json({ package: pkg });
}

export async function updatePackage(req, res) {
  const id = validatePackageId(req.params.id);
  const data = validateUpdatePackage(req.body);
  const pkg = await packagesService.updatePackage(id, data);
  res.json({ package: pkg });
}

export async function updatePackageCoordinates(req, res) {
  const id = validatePackageId(req.params.id);
  const { latitude, longitude } = validatePackageCoordinates(req.body);
  const pkg = await packagesService.updatePackageCoordinates(id, latitude, longitude);
  res.json({ package: pkg });
}

export async function deletePackage(req, res) {
  const id = validatePackageId(req.params.id);
  await packagesService.deletePackage(id);
  res.json({ message: "Package deleted successfully" });
}

export async function listFailedPackages(req, res) {
  const filters = validateFailedPackagesQuery(req.query);
  const result = await packagesService.listFailedPackages(filters);
  res.json(result);
}

export async function retryPackage(req, res) {
  const id = validatePackageId(req.params.id);
  const pkg = await packagesService.retryFailedPackage(id);
  res.json({ package: pkg });
}

export async function returnPackage(req, res) {
  const id = validatePackageId(req.params.id);
  const pkg = await packagesService.returnFailedPackage(id);
  res.json({ package: pkg });
}

export async function getPackageHistory(req, res) {
  const id = validatePackageId(req.params.id);
  const history = await packagesService.getPackageHistory(id);
  res.json(history);
}
