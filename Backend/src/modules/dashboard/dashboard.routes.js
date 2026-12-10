import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/authMiddleware.js";
import * as dashboardController from "./dashboard.controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

router.get("/history", dashboardController.getDeliveryHistory);
router.get("/history/export", dashboardController.exportHistoryCsv);
router.get("/statistics", dashboardController.getStatistics);
router.get("/cash", dashboardController.getCashSummary);
router.get("/shop-settlements", dashboardController.getShopSettlements);
router.get("/shop-settlements/export", dashboardController.exportShopSettlementsCsv);

export default router;
