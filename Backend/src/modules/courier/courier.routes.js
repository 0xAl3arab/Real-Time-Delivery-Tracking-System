import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as controller from "./courier.controller.js";

const router = Router();
router.use(requireAuth, requireRole("DELIVERY"));

router.get("/me/packages", controller.listMyPackages);
router.patch("/packages/:id/status", controller.updatePackageStatus);
router.put("/location", controller.updateLocation);
router.get("/me/history", controller.listMyHistory);

export default router;
