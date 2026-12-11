import { apiRequest, toQueryString } from './client';

export function getDeliveryHistory(filters = {}) {
  return apiRequest(`/dashboard/history${toQueryString({ page: 1, limit: 10, ...filters })}`);
}

export function getStatistics(filters = {}) {
  return apiRequest(`/dashboard/statistics${toQueryString(filters)}`);
}

export function getCashSummary(filters = {}) {
  return apiRequest(`/dashboard/cash${toQueryString(filters)}`);
}

export function getDeliveryHistoryExportUrl(filters = {}) {
  return `/api/dashboard/history/export${toQueryString(filters)}`;
}

export function getShopSettlements(filters = {}) {
  return apiRequest(`/dashboard/shop-settlements${toQueryString(filters)}`);
}

export function getShopSettlementsExportUrl(filters = {}) {
  return `/api/dashboard/shop-settlements/export${toQueryString(filters)}`;
}
