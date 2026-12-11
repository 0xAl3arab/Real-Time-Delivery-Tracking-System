import * as service from "./courier.service.js";
import { validateLocation, validatePackageId, validateStatusUpdate } from "./courier.validation.js";

export async function listMyPackages(req, res) {
  res.json({ packages: await service.listCourierPackages(req.user.id) });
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
  res.json({ attempts: await service.listCourierHistory(req.user.id) });
}
