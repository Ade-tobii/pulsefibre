import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, qs } from '@/lib/api-client'
import type { Payment, PaymentMethod, Plan, Subscription } from '@/types/api'

export interface RecordPaymentInput {
  tenantId: string
  planId: string
  amountNaira?: number
  method: PaymentMethod
  reference?: string
  paidAt?: string
  note?: string
  startMode: 'now' | 'after_current'
}

export interface RecordPaymentResult {
  payment: Payment
  subscription: Subscription
  outcome: 'activated' | 'scheduled' | 'topped_up'
  sync: { ok: boolean; error?: string } | null
  receiptWhatsappLink: string | null
}

export const paymentsApi = {
  record: (input: RecordPaymentInput) => api<RecordPaymentResult>('/payments', { method: 'POST', json: input }),
  list: (p: { page: number; tenantId?: string }) => api<Payment[]>(`/payments${qs({ ...p, limit: 25 })}`),
}

export const usePayments = (p: { page: number; tenantId?: string }) =>
  useQuery({ queryKey: ['payments', p], queryFn: () => paymentsApi.list(p), placeholderData: keepPreviousData })

export function useRecordPayment() {
  const qc = useQueryClient()
  return useMutation({ mutationFn: paymentsApi.record, onSuccess: () => qc.invalidateQueries() })
}

// Plans live here because the payment form is their main consumer.
export const plansApi = {
  list: () => api<Plan[]>('/plans'),
  update: (id: string, input: Partial<Plan>) => api<Plan>(`/plans/${id}`, { method: 'PATCH', json: input }),
}

export const usePlans = () => useQuery({ queryKey: ['plans'], queryFn: () => plansApi.list().then((r) => r.data), staleTime: 60_000 })

export function useUpdatePlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<Plan> & { id: string }) => plansApi.update(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
  })
}

export function useCreatePlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Partial<Plan>) => api<Plan>('/plans', { method: 'POST', json: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
  })
}

export function useCancelSubscription() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api(`/subscriptions/${id}/cancel`, { method: 'POST', json: {} }),
    onSuccess: () => qc.invalidateQueries(),
  })
}
