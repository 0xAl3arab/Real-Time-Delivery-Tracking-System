import * as shopsService from "./shops.service.js";
import {
  validateCreateShop,
  validateListShopsQuery,
  validateShopId,
  validateUpdateShop,
  validateUpdateShopStatus,
} from "./shops.validation.js";

export async function createShop(req, res) {
  const input = validateCreateShop(req.body);
  const shop = await shopsService.createShop(input);
  res.status(201).json({ shop });
}

export async function listShops(req, res) {
  const filters = validateListShopsQuery(req.query);
  const result = await shopsService.listShops(filters);
  res.json(result);
}

export async function getShop(req, res) {
  const id = validateShopId(req.params.id);
  const shop = await shopsService.getShopById(id);
  res.json({ shop });
}

export async function updateShop(req, res) {
  const id = validateShopId(req.params.id);
  const data = validateUpdateShop(req.body);
  const shop = await shopsService.updateShop(id, data);
  res.json({ shop });
}

export async function updateShopStatus(req, res) {
  const id = validateShopId(req.params.id);
  const { isActive } = validateUpdateShopStatus(req.body);
  const shop = await shopsService.updateShopStatus(id, isActive);
  res.json({ shop });
}

export async function deleteShop(req, res) {
  const id = validateShopId(req.params.id);
  await shopsService.deleteShop(id);
  res.json({ message: "Shop deleted successfully" });
}
