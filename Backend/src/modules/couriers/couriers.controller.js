import * as couriersService from "./couriers.service.js";
import {
  validateCourierId,
  validateCreateCourier,
  validateListCouriersQuery,
  validateResetPassword,
  validateUpdateCourier,
  validateUpdateStatus,
} from "./couriers.validation.js";

export async function createCourier(req, res) {
  const input = validateCreateCourier(req.body);
  const courier = await couriersService.createCourier(input);
  res.status(201).json({ courier });
}

export async function listCouriers(req, res) {
  const filters = validateListCouriersQuery(req.query);
  const couriers = await couriersService.listCouriers(filters);
  res.json({ couriers });
}

export async function getCourier(req, res) {
  const id = validateCourierId(req.params.id);
  const courier = await couriersService.getCourierById(id);
  res.json({ courier });
}

export async function updateCourier(req, res) {
  const id = validateCourierId(req.params.id);
  const data = validateUpdateCourier(req.body);
  const courier = await couriersService.updateCourier(id, data);
  res.json({ courier });
}

export async function updateCourierStatus(req, res) {
  const id = validateCourierId(req.params.id);
  const { isActive } = validateUpdateStatus(req.body);
  const courier = await couriersService.updateCourierStatus(id, isActive);
  res.json({ courier });
}

export async function resetCourierPassword(req, res) {
  const id = validateCourierId(req.params.id);
  const { password } = validateResetPassword(req.body);
  await couriersService.resetCourierPassword(id, password);
  res.json({ message: "Courier password reset successfully" });
}

export async function getCourierMonitoring(req, res) {
  const couriers = await couriersService.getCourierMonitoring();
  res.json({ couriers });
}

export async function getCourierActivePackages(req, res) {
  const id = validateCourierId(req.params.id);
  const packages = await couriersService.getCourierActivePackages(id);
  res.json({ packages });
}
