export function toQueryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export async function apiRequest(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const failures = data.details?.failures;
    const detailText = Array.isArray(failures)
      ? failures.map((failure) => `${failure.trackingNumber || `Package ${failure.packageId}`}: ${failure.reason}`).join('; ')
      : '';
    throw new Error([data.error || 'Request failed', detailText].filter(Boolean).join(': '));
  }

  return data;
}
