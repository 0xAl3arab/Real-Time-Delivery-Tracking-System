import { apiRequest, toQueryString } from './client';

export function getShops(filters = {}) {
  return apiRequest(`/shops${toQueryString({ page: 1, limit: 10, ...filters })}`);
}

export function getShopById(id) {
  return apiRequest(`/shops/${id}`);
}

export function createShop(payload) {
  return apiRequest('/shops', { method: 'POST', body: JSON.stringify(payload) });
}

export function updateShop(id, payload) {
  return apiRequest(`/shops/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export function updateShopStatus(id, isActive) {
  return apiRequest(`/shops/${id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) });
}

export function deleteShop(id) {
  return apiRequest(`/shops/${id}`, { method: 'DELETE' });
}
