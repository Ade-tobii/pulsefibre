/** Mirrors the backend models (backend/src/db/models.js). */

export type PlanKind = 'unlimited' | 'data' | 'day_pass' | 'topup'
export type PlanCategory = 'time' | 'monthly_data' | 'bundle' | 'topup'
export type TenantStatus = 'active' | 'suspended' | 'archived'
export type SubscriptionStatus = 'scheduled' | 'active' | 'expired' | 'exhausted' | 'cancelled'
export type PaymentMethod = 'bank_transfer' | 'cash' | 'pos' | 'other'
export type NetworkMode = 'manual' | 'mikrotik' | 'simulated'

export interface Plan {
  id: string
  code: string
  name: string
  kind: PlanKind
  category: PlanCategory
  description: string | null
  priceNaira: number
  durationHours: number | null
  dataCapMb: number | null
  downMbps: number | null
  upMbps: number | null
  maxDevices: number | null
  requiresMetering: boolean
  isActive: boolean
  sortOrder: number
  sellable: boolean
}

export interface Subscription {
  id: string
  tenantId: string
  planId: string
  status: SubscriptionStatus
  startsAt: string
  endsAt: string
  planName: string
  planKind: PlanKind
  priceNaira: number
  dataCapBytes: number | null
  bytesUsed: number
  downMbps: number | null
  upMbps: number | null
  maxDevices: number | null
  endedAt: string | null
  endedReason: string | null
  tenant?: TenantRef
}

export interface TenantRef {
  id: string
  fullName: string
  flatLabel: string
  phone?: string
}

export interface Device {
  id: string
  tenantId: string
  macAddress: string
  label: string | null
  source: 'manual' | 'discovered'
  firstSeenAt: string | null
  lastSeenAt: string | null
  createdAt: string
}

export interface Tenant extends TenantRef {
  phone: string
  email: string | null
  notes: string | null
  status: TenantStatus
  networkUsername: string
  accessState: 'unknown' | 'granted' | 'revoked'
  networkSyncedAt: string | null
  networkSyncError: string | null
  lastSeenAt: string | null
  termsAcceptedAt: string | null
  termsVersion: string | null
  sharingFlaggedAt: string | null
  createdAt: string
}

export interface TenantListItem extends Tenant {
  currentSubscription: Subscription | null
  queuedSubscriptions: number
  online: boolean
}

export interface Payment {
  id: string
  tenantId: string
  planId: string
  subscriptionId: string | null
  amountNaira: number
  method: PaymentMethod
  reference: string | null
  paidAt: string
  note: string | null
  tenant?: TenantRef
  plan?: Pick<Plan, 'id' | 'name' | 'kind'>
  subscription?: Pick<Subscription, 'id' | 'status' | 'startsAt' | 'endsAt'>
}

export interface TenantDetail extends Tenant {
  devices: Device[]
  activeSubscription: Subscription | null
  scheduledSubscriptions: Subscription[]
  subscriptions: Subscription[]
  payments: Payment[]
  online: boolean
  openSessions: number
}

export interface NetworkSession {
  id: string
  tenantId: string | null
  username: string
  macAddress: string | null
  ipAddress: string | null
  startedAt: string
  lastSeenAt: string
  endedAt: string | null
  bytesDown: number
  bytesUp: number
  tenant?: TenantRef | null
}

export interface DailyUsage {
  day: string
  bytesDown: number
  bytesUp: number
}

export interface RouterTask {
  id: string
  tenantId: string
  action: 'allow' | 'block'
  title: string
  instructions: string
  macAddresses: string[]
  status: 'pending' | 'done' | 'dismissed'
  createdAt: string
  completedAt: string | null
  tenant?: TenantRef
}

export interface AppNotification {
  id: string
  tenantId: string | null
  type:
    | 'payment_recorded'
    | 'expiring_soon'
    | 'expired'
    | 'data_low'
    | 'data_exhausted'
    | 'system'
    | 'sharing_detected'
    | 'high_usage'
  message: string
  whatsappLink: string | null
  status: 'open' | 'dismissed'
  createdAt: string
  tenant?: TenantRef | null
}

export interface NetworkStatus {
  mode: NetworkMode
  capabilities: { metering: boolean; liveSessions: boolean; autoEnforce: boolean }
  health: { ok: boolean; message: string; details?: Record<string, unknown> } | null
  tenantsWithSyncErrors: number
  sharingMode: 'watch' | 'block'
}

export interface BreakEven {
  status: 'profitable' | 'on_track' | 'not_covering_costs'
  launchMonth: string
  monthsSinceLaunch: number
  revenueTotal: number
  runningCostTotal: number
  setupTotal: number
  otherExpenses: number
  setupRecovered: number
  net: number
  avgMonthlyProfit: number
  monthsToBreakEven: number | null
  projectedMonth: string | null
}

export interface FinanceSummary {
  settings: {
    lineMonthlyCostNaira: number
    otherMonthlyCostNaira: number
    launchDate: string | null
    lineMonthlyCapGb: number | null
    lineResetDay: number
  }
  monthlyCost: number
  thisMonth: { month: string; revenue: number; cost: number; profit: number; coveragePercent: number | null }
  history: { month: string; revenue: number; cost: number }[]
  breakEven: BreakEven
}

export interface BuildingUsage {
  usedBytes: number
  capGb: number | null
  capBytes: number | null
  percent: number | null
  projectedBytes: number
  resetDay: number
  cycleStart: string
  cycleEnd: string
  daysElapsed: number
  daysTotal: number
  daysRemaining: number
}

export interface Expense {
  id: string
  label: string
  category: 'setup' | 'monthly' | 'other'
  amountNaira: number
  incurredAt: string
  note: string | null
}

export interface Overview {
  tenants: { active: number; withActivePlan: number }
  online: { tenants: number; devices: number } | null
  usageTodayBytes: number
  buildingUsage: BuildingUsage
  planMix: { plan: string; count: number }[]
  expiringSoon: { subscriptionId: string; tenant: TenantRef; planName: string; endsAt: string; renewed: boolean }[]
  pendingTasks: number
  notifications: AppNotification[]
  finance: Pick<FinanceSummary, 'thisMonth' | 'breakEven' | 'history'>
  network: NetworkStatus
}

export interface Admin {
  id: string
  email: string
  name: string
  lastLoginAt: string | null
}
