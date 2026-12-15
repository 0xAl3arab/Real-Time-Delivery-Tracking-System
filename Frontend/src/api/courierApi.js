import { apiRequest } from './client';
import { trackingSocket } from '../realtime';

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

export function sendCourierLocation(latitude, longitude) {
  if (!trackingSocket.connected) {
    return updateCourierLocation(latitude, longitude).then((location) => ({ location, transport: 'http' }));
  }

  return new Promise((resolve) => {
    trackingSocket.timeout(5000).emit('courier:location', { latitude, longitude }, (timeoutError, response) => {
      if (!timeoutError && response?.ok) {
        resolve({ location: response.location, transport: 'socket' });
        return;
      }
      updateCourierLocation(latitude, longitude)
        .then((location) => resolve({ location, transport: 'http' }))
        .catch((error) => resolve({ error }));
    });
  });
}

export function getMyHistory() {
  return apiRequest('/courier/me/history');
}

export function getMyRun() {
  return apiRequest('/courier/trips/me').then(({ trip, ...data }) => ({ ...data, run: trip }));
}

export function startRun() {
  return apiRequest('/courier/trips/start', { method: 'POST' })
    .then(({ trip, ...data }) => ({ ...data, run: trip }));
}

export function endRun() {
  return apiRequest('/courier/trips/end', { method: 'POST' })
    .then(({ trip, ...data }) => ({ ...data, run: trip }));
}

export function getPublicTrackingInfo(trackingNumber) {
  return apiRequest(`/tracking/${encodeURIComponent(trackingNumber.trim())}`);
}
