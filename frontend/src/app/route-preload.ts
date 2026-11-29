import { lazy } from 'react'

export const routeLoaders = {
  '/': () => import('@/features/dashboard/OverviewPage'),
  '/tenants': () => import('@/features/tenants/TenantsPage'),
  '/payments': () => import('@/features/payments/PaymentsPage'),
  '/tasks': () => import('@/features/network/TasksPage'),
  '/plans': () => import('@/features/payments/PlansPage'),
  '/money': () => import('@/features/finance/MoneyPage'),
} as const

export const lazyPages = {
  Login: lazy(() => import('@/features/auth/LoginPage')),
  Overview: lazy(routeLoaders['/']),
  Tenants: lazy(routeLoaders['/tenants']),
  TenantDetail: lazy(() => import('@/features/tenants/TenantDetailPage')),
  Payments: lazy(routeLoaders['/payments']),
  Plans: lazy(routeLoaders['/plans']),
  Tasks: lazy(routeLoaders['/tasks']),
  Money: lazy(routeLoaders['/money']),
  PortalLogin: lazy(() => import('@/features/portal/PortalLoginPage')),
  PortalDashboard: lazy(() => import('@/features/portal/PortalDashboardPage')),
  Join: lazy(() => import('@/features/portal/JoinPage')),
  Terms: lazy(() => import('@/features/portal/TermsPage')),
  NotFound: lazy(() => import('./NotFoundPage')),
} as const

export function preloadRoute(path: string) {
  const loader = routeLoaders[path as keyof typeof routeLoaders]
  if (loader) void loader()
}
