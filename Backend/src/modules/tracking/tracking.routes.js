import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import * as trackingController from "./tracking.controller.js";

const router = Router();
const trackingLookupLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many tracking searches. Please wait one minute and try again." },
});

router.get("/:trackingNumber", trackingLookupLimiter, trackingController.getTrackingInfo);

export default router;
