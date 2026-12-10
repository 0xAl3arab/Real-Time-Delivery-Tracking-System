import { apiRequest } from './client';

export function getPackages({
  status,
  shopId,
  city,
  search,
  page = 1,
  limit = 10,
} = {}) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (shopId) params.set('shopId', String(shopId));
  if (city) params.set('city', city);
  if (search) params.set('search', search);
  params.set('page', String(page));
  params.set('limit', String(limit));

  return apiRequest(`/packages?${params.toString()}`);
}

export function getPackageById(id) {
  return apiRequest(`/packages/${id}`);
}

export function getPackageByTracking(trackingNumber) {
  return apiRequest(`/packages/tracking/${encodeURIComponent(trackingNumber)}`);
}

export function createPackage(payload) {
  return apiRequest('/packages', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updatePackage(id, payload) {
  return apiRequest(`/packages/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deletePackage(id) {
  return apiRequest(`/packages/${id}`, {
    method: 'DELETE',
  });
}

export function getFailedPackages({
  shopId,
  courierId,
  city,
  page = 1,
  limit = 10,
} = {}) {
  const params = new URLSearchParams();
  if (shopId) params.set('shopId', String(shopId));
  if (courierId) params.set('courierId', String(courierId));
  if (city) params.set('city', city);
  params.set('page', String(page));
  params.set('limit', String(limit));

  return apiRequest(`/packages/failed?${params.toString()}`);
}

export function retryPackage(id) {
  return apiRequest(`/packages/${id}/retry`, {
    method: 'POST',
  });
}

export function returnPackage(id) {
  return apiRequest(`/packages/${id}/return`, {
    method: 'POST',
  });
}

export function getPackageHistory(id) {
  return apiRequest(`/packages/${id}/history`);
}
