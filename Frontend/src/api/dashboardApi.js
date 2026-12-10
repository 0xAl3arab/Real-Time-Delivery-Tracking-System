import { apiRequest } from './client';

export function getDeliveryHistory({
  startDate,
  endDate,
  courierId,
  shopId,
  status,
  page = 1,
  limit = 10,
} = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (courierId) params.set('courierId', String(courierId));
  if (shopId) params.set('shopId', String(shopId));
  if (status) params.set('status', status);
  params.set('page', String(page));
  params.set('limit', String(limit));

  return apiRequest(`/dashboard/history?${params.toString()}`);
}

export function getStatistics({ startDate, endDate } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);

  const query = params.toString();
  return apiRequest(`/dashboard/statistics${query ? `?${query}` : ''}`);
}

export function getCashSummary({ startDate, endDate, courierId } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (courierId) params.set('courierId', String(courierId));

  const query = params.toString();
  return apiRequest(`/dashboard/cash${query ? `?${query}` : ''}`);
}

export function getDeliveryHistoryExportUrl({
  startDate,
  endDate,
  courierId,
  shopId,
  status,
} = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (courierId) params.set('courierId', String(courierId));
  if (shopId) params.set('shopId', String(shopId));
  if (status) params.set('status', status);

  const query = params.toString();
  return `/api/dashboard/history/export${query ? `?${query}` : ''}`;
}

export function getShopSettlements({ startDate, endDate } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);

  const query = params.toString();
  return apiRequest(`/dashboard/shop-settlements${query ? `?${query}` : ''}`);
}

export function getShopSettlementsExportUrl({ startDate, endDate } = {}) {
  const params = new URLSearchParams();
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);

  const query = params.toString();
  return `/api/dashboard/shop-settlements/export${query ? `?${query}` : ''}`;
}
