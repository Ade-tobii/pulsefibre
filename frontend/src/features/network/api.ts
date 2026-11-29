import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '@/lib/api-client'
import type { AppNotification, NetworkSession, NetworkStatus, Overview, RouterTask } from '@/types/api'

export const useOverview = () =>
  useQuery({
    queryKey: ['overview'],
    queryFn: () => api<Overview>('/dashboard/overview').then((r) => r.data),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })

export const usePendingTaskCount = () =>
  useQuery({
    queryKey: ['network', 'tasks', 'pending-count'],
    queryFn: () => api<RouterTask[]>('/network/tasks?status=pending&limit=1').then((r) => r.meta?.total ?? 0),
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })

export const useNetworkStatus = () =>
  useQuery({ queryKey: ['network', 'status'], queryFn: () => api<NetworkStatus>('/network/status').then((r) => r.data), staleTime: 60_000 })

export const useLiveSessions = (enabled: boolean) =>
  useQuery({
    queryKey: ['network', 'live'],
    queryFn: () => api<NetworkSession[]>('/network/live').then((r) => r.data),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    enabled,
  })

export const useRouterTasks = (status: 'pending' | 'done' | undefined, page = 1) =>
  useQuery({
    queryKey: ['network', 'tasks', status, page],
    queryFn: () => api<RouterTask[]>(`/network/tasks${qs({ status, page, limit: 50 })}`),
    placeholderData: keepPreviousData,
  })

export function useCompleteTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'done' | 'dismissed' }) =>
      api(`/network/tasks/${id}/complete`, { method: 'POST', json: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['network'] }).then(() => qc.invalidateQueries({ queryKey: ['overview'] })),
  })
}

export function useRefreshNetwork() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api('/network/refresh', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries(),
  })
}

export function useDismissNotification() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<AppNotification>(`/notifications/${id}/dismiss`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['overview'] }),
  })
}
