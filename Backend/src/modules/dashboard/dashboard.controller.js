import * as dashboardService from "./dashboard.service.js";
import {
  validateCashQuery,
  validateDateRangeQuery,
  validateHistoryQuery,
} from "./dashboard.validation.js";

export async function getDeliveryHistory(req, res) {
  const filters = validateHistoryQuery(req.query);
  const result = await dashboardService.getDeliveryHistory(filters);
  res.json(result);
}

export async function getStatistics(req, res) {
  const dateRange = validateDateRangeQuery(req.query);
  const stats = await dashboardService.getStatistics(dateRange);
  res.json(stats);
}

export async function getCashSummary(req, res) {
  const filters = validateCashQuery(req.query);
  const summary = await dashboardService.getCashSummary(filters);
  res.json(summary);
}
