import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as shopsController from "./shops.controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.post("/", shopsController.createShop);
router.get("/", shopsController.listShops);
router.get("/:id", shopsController.getShop);
router.patch("/:id", shopsController.updateShop);
router.patch("/:id/status", shopsController.updateShopStatus);
router.delete("/:id", shopsController.deleteShop);

export default router;
