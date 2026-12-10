import { apiRequest } from './client';

export function getCouriers(isActive) {
  const query = isActive === undefined ? '' : `?isActive=${isActive}`;
  return apiRequest(`/couriers${query}`);
}

export function getCourierById(id) {
  return apiRequest(`/couriers/${id}`);
}

export function createCourier(payload) {
  return apiRequest('/couriers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateCourier(id, payload) {
  return apiRequest(`/couriers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function updateCourierStatus(id, isActive) {
  return apiRequest(`/couriers/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export function resetCourierPassword(id, password) {
  return apiRequest(`/couriers/${id}/password`, {
    method: 'PATCH',
    body: JSON.stringify({ password }),
  });
}

export function getCourierMonitoring() {
  return apiRequest('/couriers/monitoring');
}

export function getCourierActivePackages(id) {
  return apiRequest(`/couriers/${id}/active-packages`);
}
