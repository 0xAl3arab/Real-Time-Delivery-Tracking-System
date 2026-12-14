import { apiRequest, toQueryString } from './client';

export function getPackages(filters = {}) {
  return apiRequest(`/packages${toQueryString({ page: 1, limit: 10, ...filters })}`);
}

export function getPackageById(id) {
  return apiRequest(`/packages/${id}`);
}

export function getPackageByTracking(trackingNumber) {
  return apiRequest(`/packages/tracking/${encodeURIComponent(trackingNumber)}`);
}

export function createPackage(payload) {
  return apiRequest('/packages', { method: 'POST', body: JSON.stringify(payload) });
}

export function updatePackage(id, payload) {
  return apiRequest(`/packages/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export function updatePackageCoordinates(id, payload) {
  return apiRequest(`/packages/${id}/coordinates`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export function deletePackage(id) {
  return apiRequest(`/packages/${id}`, { method: 'DELETE' });
}

export function getFailedPackages(filters = {}) {
  return apiRequest(`/packages/failed${toQueryString({ page: 1, limit: 10, ...filters })}`);
}

export function retryPackage(id) {
  return apiRequest(`/packages/${id}/retry`, { method: 'POST' });
}

export function returnPackage(id) {
  return apiRequest(`/packages/${id}/return`, { method: 'POST' });
}

export function getPackageHistory(id) {
  return apiRequest(`/packages/${id}/history`);
}
