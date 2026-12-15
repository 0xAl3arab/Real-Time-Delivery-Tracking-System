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

function getErrorMessage(data) {
  let message = data.error || 'Request failed';
  const failures = data.details?.failures;
  if (!Array.isArray(failures)) return message;

  const failureMessages = [];
  for (const failure of failures) {
    const packageName = failure.trackingNumber || `Package ${failure.packageId}`;
    failureMessages.push(`${packageName}: ${failure.reason}`);
  }

  if (failureMessages.length > 0) {
    message += `: ${failureMessages.join('; ')}`;
  }
  return message;
}

export async function apiRequest(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: options.credentials ?? 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(getErrorMessage(data));
  }

  return data;
}
