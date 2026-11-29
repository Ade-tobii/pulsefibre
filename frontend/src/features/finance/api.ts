import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api-client'
import type { Expense, FinanceSummary } from '@/types/api'

export const useFinance = () =>
  useQuery({ queryKey: ['finance', 'summary'], queryFn: () => api<FinanceSummary>('/finance/summary').then((r) => r.data) })

export const useExpenses = () =>
  useQuery({ queryKey: ['finance', 'expenses'], queryFn: () => api<Expense[]>('/finance/expenses').then((r) => r.data) })

export interface BusinessSettings {
  bankName: string
  accountNumber: string
  accountName: string
  paymentInstructions: string
  ownerWhatsapp: string
}

export const useBusiness = () =>
  useQuery({
    queryKey: ['finance', 'business'],
    queryFn: () => api<BusinessSettings>('/finance/business').then((r) => r.data),
  })

function useInvalidateFinance() {
  const qc = useQueryClient()
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['finance'] }), qc.invalidateQueries({ queryKey: ['overview'] })])
}

export function useUpdateFinanceSettings() {
  const onSuccess = useInvalidateFinance()
  return useMutation({
    mutationFn: (input: Partial<FinanceSummary['settings']>) => api('/finance/settings', { method: 'PATCH', json: input }),
    onSuccess,
  })
}

export function useUpdateBusiness() {
  const onSuccess = useInvalidateFinance()
  return useMutation({
    mutationFn: (input: Partial<BusinessSettings>) => api('/finance/business', { method: 'PATCH', json: input }),
    onSuccess,
  })
}

export function useCreateExpense() {
  const onSuccess = useInvalidateFinance()
  return useMutation({
    mutationFn: (input: Omit<Expense, 'id'>) => api<Expense>('/finance/expenses', { method: 'POST', json: input }),
    onSuccess,
  })
}

export function useDeleteExpense() {
  const onSuccess = useInvalidateFinance()
  return useMutation({ mutationFn: (id: string) => api(`/finance/expenses/${id}`, { method: 'DELETE' }), onSuccess })
}
