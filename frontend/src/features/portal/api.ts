import { useQuery } from '@tanstack/react-query'
import { api, tenantTokenStore } from '@/lib/api-client'
import type { DailyUsage, PlanCategory, PlanKind, SubscriptionStatus } from '@/types/api'

export interface PortalPlan {
  id: string
  name: string
  category: PlanCategory
  kind: PlanKind
  description: string | null
  priceNaira: number
  durationHours: number | null
  dataCapMb: number | null
  downMbps: number | null
  maxDevices: number | null
  buyWhatsappLink: string | null
}

export interface PortalSubscription {
  id: string
  planName: string
  planKind: PlanKind
  status: SubscriptionStatus
  startsAt: string
  endsAt: string
  dataCapBytes: number | null
  bytesUsed: number
  downMbps: number | null
  maxDevices: number | null
}

export interface PortalBankDetails {
  bankName: string | null
  accountNumber: string | null
  accountName: string | null
}

export interface PortalDashboard {
  business: {
    name: string
    bankDetails: PortalBankDetails | null
    paymentInstructions: string | null
    contactWhatsappLink: string | null
  }
  tenant: { fullName: string; flatLabel: string; username: string; status: 'active' | 'suspended' | 'archived' }
  capabilities: { metering: boolean; liveSessions: boolean; autoEnforce: boolean }
  terms: { version: string; acceptedAt: string | null; mustAccept: boolean }
  online: boolean
  current: PortalSubscription | null
  queued: PortalSubscription[]
  usage: DailyUsage[]
  sessions: { id: string; macAddress: string | null; startedAt: string; endedAt: string | null; bytesDown: number; bytesUp: number }[]
  payments: { id: string; paidAt: string; amountNaira: number; planName?: string }[]
  plans: PortalPlan[]
}

export const portalApi = {
  login: (username: string, password: string) =>
    api<{ token: string }>('/portal/login', { method: 'POST', json: { username, password }, as: 'tenant' }),
  me: () => api<PortalDashboard>('/portal/me', { as: 'tenant' }),
  acceptTerms: (version: string) =>
    api<{ version: string; acceptedAt: string }>('/portal/terms/accept', { method: 'POST', json: { version }, as: 'tenant' }),
}

export const usePortal = () =>
  useQuery({
    queryKey: ['portal', 'me'],
    queryFn: () => portalApi.me().then((r) => r.data),
    enabled: Boolean(tenantTokenStore.get()),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })
