export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: { path: string; message: string }[]

  constructor(status: number, code: string, message: string, details?: { path: string; message: string }[]) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

const BASE = import.meta.env.VITE_API_URL ?? '/api/v1'
function makeTokenStore(key: string) {
  let cached: string | null | undefined
  return {
    get: () => {
      if (cached !== undefined) return cached
      try {
        cached = localStorage.getItem(key)
      } catch {
        cached = null
      }
      return cached
    },
    set: (t: string) => {
      cached = t
      try {
        localStorage.setItem(key, t)
      } catch {
        /* private mode: session lasts until reload */
      }
    },
    clear: () => {
      cached = null
      try {
        localStorage.removeItem(key)
      } catch {
        /* ignore */
      }
    },
  }
}

/** Admin dashboard session. */
export const tokenStore = makeTokenStore('pf_token')
/** Tenant portal session: kept separate so a tenant on a shared device never gets admin access. */
export const tenantTokenStore = makeTokenStore('pf_tenant_token')

export interface Envelope<T> {
  data: T
  meta?: { page: number; limit: number; total: number; pages: number; totalNaira?: number }
}

/** The only place that knows about HTTP. Returns the backend's { data, meta } envelope. */
export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown; as?: 'admin' | 'tenant' } = {},
): Promise<Envelope<T>> {
  const { json, as = 'admin', ...rest } = init
  const store = as === 'tenant' ? tenantTokenStore : tokenStore
  const token = store.get()
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      ...rest,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      headers: {
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...rest.headers,
      },
    })
  } catch {
    throw new ApiError(0, 'OFFLINE', 'Cannot reach the PulseFibre server. Check your internet connection.')
  }

  if (res.status === 401 && token) {
    store.clear()
    window.dispatchEvent(new Event(as === 'tenant' ? 'portal:logout' : 'auth:logout'))
  }

  const body = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) {
    const err = body?.error ?? {}
    throw new ApiError(res.status, err.code ?? 'UNKNOWN', err.message ?? res.statusText, err.details)
  }
  return body as Envelope<T>
}

export const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : ''
}
