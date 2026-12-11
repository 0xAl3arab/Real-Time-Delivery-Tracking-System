import { apiRequest, toQueryString } from './client';

export function getUnassignedPackages(filters = {}) {
  return apiRequest(`/assignments/unassigned${toQueryString({ page: 1, limit: 10, ...filters })}`);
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
  return apiRequest(`/assignments/courier/${courierId}${toQueryString({ status })}`);
}
