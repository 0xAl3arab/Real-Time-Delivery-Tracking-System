import * as trackingService from "./tracking.service.js";
import { validateTrackingNumber } from "./tracking.validation.js";

export async function getTrackingInfo(req, res) {
  const trackingNumber = validateTrackingNumber(req.params.trackingNumber);
  const packageInfo = await trackingService.getPublicTracking(trackingNumber);
  res.json({ package: packageInfo });
}
