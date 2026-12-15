import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as controller from "./courier.controller.js";

const router = Router();
router.use(requireAuth, requireRole("DELIVERY"));

router.get("/me/packages", controller.listMyPackages);
router.get("/me/packages/:id", controller.getMyPackage);
router.patch("/packages/:id/status", controller.updatePackageStatus);
router.put("/location", controller.updateLocation);
router.get("/me/history", controller.listMyHistory);
router.post("/trips/start", controller.startRun);
router.get("/trips/me", controller.getMyRun);
router.post("/trips/end", controller.endRun);
router.post("/deliveries/confirm", controller.confirmDelivered);
router.post("/deliveries/report-failed", controller.reportFailed);

export default router;