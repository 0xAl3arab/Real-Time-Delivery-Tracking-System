import { Router } from "express";
import * as trackingController from "./tracking.controller.js";

const router = Router();

router.get("/:trackingNumber", trackingController.getTrackingInfo);

export default router;
