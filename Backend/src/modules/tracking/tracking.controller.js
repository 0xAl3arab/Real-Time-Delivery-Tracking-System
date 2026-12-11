import * as trackingService from "./tracking.service.js";

export async function getTrackingInfo(req, res) {
  const trackingNumber = typeof req.params.trackingNumber === "string"
    ? req.params.trackingNumber
    : "";
  if (!trackingNumber.trim()) {
    return res.status(400).json({ error: "Tracking number is required" });
  }

  const packageInfo = await trackingService.getPublicTracking(trackingNumber);
  res.json({ package: packageInfo });
}
