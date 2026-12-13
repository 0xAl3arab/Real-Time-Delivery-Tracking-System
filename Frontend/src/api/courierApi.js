import { apiRequest } from './client';

export function getMyPackages() {
  return apiRequest('/courier/me/packages');
}

export function updatePackageStatus(packageId, status, failureReason) {
  return apiRequest(`/courier/packages/${packageId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, failureReason: failureReason || null }),
  });
}

export function updateCourierLocation(latitude, longitude) {
  return apiRequest('/courier/location', {
    method: 'PUT',
    body: JSON.stringify({ latitude, longitude }),
  });
}

export function getMyHistory() {
  return apiRequest('/courier/me/history');
}

export function trackPackage(trackingNumber) {
  return apiRequest(`/tracking/${encodeURIComponent(trackingNumber.trim())}`);
}
