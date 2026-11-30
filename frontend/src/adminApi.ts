export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export async function api(url: string, options?: RequestInit) {
  const response = await fetch(url, options)
  if (!response.ok) {
    if (response.status === 401 && url.startsWith('/api/admin/albums')) window.dispatchEvent(new Event('owner-session-expired'))
    const body = await response.json().catch(() => null)
    throw new ApiError(typeof body?.detail === 'string' ? body.detail : `Request failed (${response.status}). Please retry.`, response.status)
  }
  return response.json()
}

