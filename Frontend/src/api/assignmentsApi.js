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

export function getCourierOpenRun(courierId) {
  return apiRequest(`/assignments/courier/${courierId}/run`);
}

export function getCourierRuns() {
  return apiRequest('/assignments/runs');
}

export function createCourierRun(courierId, packageIds) {
  return apiRequest('/assignments/runs', {
    method: 'POST',
    body: JSON.stringify({ courierId, packageIds }),
  });
}

export function replaceCourierRunPackages(runId, packageIds) {
  return apiRequest(`/assignments/runs/${runId}/packages`, {
    method: 'PUT',
    body: JSON.stringify({ packageIds }),
  });
}

export function cancelCourierRun(runId) {
  return apiRequest(`/assignments/runs/${runId}`, { method: 'DELETE' });
}
