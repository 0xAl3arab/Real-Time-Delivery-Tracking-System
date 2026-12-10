import * as trackingService from "./tracking.service.js";

export async function getTrackingInfo(req, res) {
  await trackingService.notImplemented();
  res.status(501).json({ error: "Tracking module not implemented yet" });
}
