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

export async function exportHistoryCsv(req, res) {
  const filters = validateHistoryQuery(req.query);
  const csv = await dashboardService.exportDeliveryHistoryCsv(filters);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="delivery-history.csv"'
  );
  res.send(csv);
}

export async function getShopSettlements(req, res) {
  const dateRange = validateDateRangeQuery(req.query);
  const settlements = await dashboardService.getShopSettlements(dateRange);
  res.json({ settlements });
}

export async function exportShopSettlementsCsv(req, res) {
  const dateRange = validateDateRangeQuery(req.query);
  const csv = await dashboardService.exportShopSettlementsCsv(dateRange);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="shop-settlements.csv"'
  );
  res.send(csv);
}
