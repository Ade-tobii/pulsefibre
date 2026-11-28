import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '@/lib/api-client'
import type { DailyUsage, Device, NetworkSession, Tenant, TenantDetail, TenantListItem } from '@/types/api'

export interface TenantInput {
  fullName: string
  flatLabel: string
  phone: string
  email?: string | null
  notes?: string | null
}

export const tenantKeys = {
  all: ['tenants'] as const,
  list: (p: object) => ['tenants', 'list', p] as const,
  detail: (id: string) => ['tenants', 'detail', id] as const,
  usage: (id: string, days: number) => ['tenants', 'usage', id, days] as const,
  sessions: (id: string, page: number) => ['tenants', 'sessions', id, page] as const,
}

export const tenantsApi = {
  list: (p: { search?: string; status?: string }) => api<TenantListItem[]>(`/tenants${qs(p)}`),
  get: (id: string) => api<TenantDetail>(`/tenants/${id}`),
  create: (input: TenantInput) => api<Tenant>('/tenants', { method: 'POST', json: input }),
  update: (id: string, input: Partial<TenantInput>) => api<Tenant>(`/tenants/${id}`, { method: 'PATCH', json: input }),
  setStatus: (id: string, action: 'suspend' | 'reactivate' | 'archive') =>
    api<{ tenant: Tenant }>(`/tenants/${id}/${action}`, { method: 'POST' }),
  sync: (id: string) => api<{ ok: boolean; error?: string }>(`/tenants/${id}/sync`, { method: 'POST' }),
  credentials: (id: string) => api<Credentials>(`/tenants/${id}/credentials`),
  resetCredentials: (id: string) => api<Credentials>(`/tenants/${id}/credentials/reset`, { method: 'POST' }),
  addDevice: (id: string, input: { macAddress: string; label?: string }) =>
    api<Device>(`/tenants/${id}/devices`, { method: 'POST', json: input }),
  removeDevice: (id: string, deviceId: string) => api<null>(`/tenants/${id}/devices/${deviceId}`, { method: 'DELETE' }),
  usage: (id: string, days: number) => api<DailyUsage[]>(`/tenants/${id}/usage${qs({ days })}`),
  sessions: (id: string, page: number) => api<NetworkSession[]>(`/tenants/${id}/sessions${qs({ page, limit: 15 })}`),
}

export interface Credentials {
  username: string
  password: string
  howToConnect: string
}

export const useTenants = (p: { search?: string; status?: string }) =>
  useQuery({ queryKey: tenantKeys.list(p), queryFn: () => tenantsApi.list(p), placeholderData: keepPreviousData, refetchInterval: 60_000 })

export const useTenant = (id: string) =>
  useQuery({ queryKey: tenantKeys.detail(id), queryFn: () => tenantsApi.get(id).then((r) => r.data), refetchInterval: 60_000 })

export const useTenantUsage = (id: string, days = 30) =>
  useQuery({ queryKey: tenantKeys.usage(id, days), queryFn: () => tenantsApi.usage(id, days).then((r) => r.data) })

export const useTenantSessions = (id: string, page: number) =>
  useQuery({ queryKey: tenantKeys.sessions(id, page), queryFn: () => tenantsApi.sessions(id, page), placeholderData: keepPreviousData })

/** Any tenant change can affect lists, the dashboard and router tasks — refresh them all. */
function useInvalidateAll() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries()
}

export function useCreateTenant() {
  const invalidate = useInvalidateAll()
  return useMutation({ mutationFn: tenantsApi.create, onSuccess: invalidate })
}

export function useUpdateTenant(id: string) {
  const invalidate = useInvalidateAll()
  return useMutation({ mutationFn: (input: Partial<TenantInput>) => tenantsApi.update(id, input), onSuccess: invalidate })
}

export function useTenantAction(id: string) {
  const invalidate = useInvalidateAll()
  return useMutation({
    mutationFn: (action: 'suspend' | 'reactivate' | 'archive' | 'sync'): Promise<unknown> =>
      action === 'sync' ? tenantsApi.sync(id) : tenantsApi.setStatus(id, action),
    onSuccess: invalidate,
  })
}

export function useAddDevice(id: string) {
  const invalidate = useInvalidateAll()
  return useMutation({ mutationFn: (input: { macAddress: string; label?: string }) => tenantsApi.addDevice(id, input), onSuccess: invalidate })
}

export function useRemoveDevice(id: string) {
  const invalidate = useInvalidateAll()
  return useMutation({ mutationFn: (deviceId: string) => tenantsApi.removeDevice(id, deviceId), onSuccess: invalidate })
}
