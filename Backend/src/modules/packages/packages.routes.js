import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as packagesController from "./packages.controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.post("/", packagesController.createPackage);
router.get("/", packagesController.listPackages);
router.get("/failed", packagesController.listFailedPackages);
router.get("/tracking/:trackingNumber", packagesController.getPackageByTracking);
router.get("/:id/history", packagesController.getPackageHistory);
router.patch("/:id/coordinates", packagesController.updatePackageCoordinates);
router.post("/:id/retry", packagesController.retryPackage);
router.post("/:id/return", packagesController.returnPackage);
router.get("/:id", packagesController.getPackage);
router.patch("/:id", packagesController.updatePackage);
router.delete("/:id", packagesController.deletePackage);

export default router;
