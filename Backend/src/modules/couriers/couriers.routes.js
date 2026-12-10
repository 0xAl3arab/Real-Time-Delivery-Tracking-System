import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as couriersController from "./couriers.controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.post("/", couriersController.createCourier);
router.get("/", couriersController.listCouriers);
router.get("/monitoring", couriersController.getCourierMonitoring);
router.get("/:id/active-packages", couriersController.getCourierActivePackages);
router.get("/:id", couriersController.getCourier);
router.patch("/:id", couriersController.updateCourier);
router.patch("/:id/status", couriersController.updateCourierStatus);
router.patch("/:id/password", couriersController.resetCourierPassword);

export default router;
