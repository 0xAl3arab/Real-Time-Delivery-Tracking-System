import { apiRequest } from './client';

export function loginRequest(credentials) {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  });
}

export function logoutRequest() {
  return apiRequest('/auth/logout', {
    method: 'POST',
  });
}

export function getMeRequest() {
  return apiRequest('/auth/me');
}
