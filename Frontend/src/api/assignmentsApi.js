import { apiRequest } from './client';

export function getUnassignedPackages({ shopId, city, page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams();
  if (shopId) params.set('shopId', String(shopId));
  if (city) params.set('city', city);
  params.set('page', String(page));
  params.set('limit', String(limit));

  return apiRequest(`/assignments/unassigned?${params.toString()}`);
}

export function assignPackages(courierId, packageIds) {
  return apiRequest('/assignments/assign', {
    method: 'POST',
    body: JSON.stringify({ courierId, packageIds }),
  });
}

export function unassignPackages(packageIds) {
  return apiRequest('/assignments/unassign', {
    method: 'POST',
    body: JSON.stringify({ packageIds }),
  });
}

export function reassignPackages(courierId, packageIds) {
  return apiRequest('/assignments/reassign', {
    method: 'POST',
    body: JSON.stringify({ courierId, packageIds }),
  });
}

export function getCourierPackages(courierId, status) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest(`/assignments/courier/${courierId}${query}`);
}
