import { apiRequest } from './client';

export function getShops({ isActive, search, page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams();
  if (isActive !== undefined) params.set('isActive', String(isActive));
  if (search) params.set('search', search);
  params.set('page', String(page));
  params.set('limit', String(limit));

  return apiRequest(`/shops?${params.toString()}`);
}

export function getShopById(id) {
  return apiRequest(`/shops/${id}`);
}

export function createShop(payload) {
  return apiRequest('/shops', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateShop(id, payload) {
  return apiRequest(`/shops/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function updateShopStatus(id, isActive) {
  return apiRequest(`/shops/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export function deleteShop(id) {
  return apiRequest(`/shops/${id}`, {
    method: 'DELETE',
  });
}
