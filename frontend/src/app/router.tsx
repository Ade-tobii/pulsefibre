import { lazy } from 'react'
import { createBrowserRouter, Link } from 'react-router-dom'
import { EmptyState } from '@/components/ui/Card'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { RootLayout } from '@/layouts/RootLayout'

const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const OverviewPage = lazy(() => import('@/features/dashboard/OverviewPage'))
const TenantsPage = lazy(() => import('@/features/tenants/TenantsPage'))
const TenantDetailPage = lazy(() => import('@/features/tenants/TenantDetailPage'))
const PaymentsPage = lazy(() => import('@/features/payments/PaymentsPage'))
const PlansPage = lazy(() => import('@/features/payments/PlansPage'))
const TasksPage = lazy(() => import('@/features/network/TasksPage'))
const MoneyPage = lazy(() => import('@/features/finance/MoneyPage'))
const PortalLoginPage = lazy(() => import('@/features/portal/PortalLoginPage'))
const PortalDashboardPage = lazy(() => import('@/features/portal/PortalDashboardPage'))
const JoinPage = lazy(() => import('@/features/portal/JoinPage'))
const TermsPage = lazy(() => import('@/features/portal/TermsPage'))

function NotFound() {
  return (
    <EmptyState title="Page not found">
      <Link to="/" className="underline">
        Back to overview
      </Link>
    </EmptyState>
  )
}

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  // Tenant self-service portal (separate login, no admin access)
  { path: '/my/login', element: <PortalLoginPage /> },
  { path: '/my', element: <PortalDashboardPage /> },
  { path: '/join', element: <JoinPage /> },
  { path: '/terms', element: <TermsPage /> }, // public: plans for people who aren't customers yet
  {
    element: (
      <ProtectedRoute>
        <RootLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'tenants', element: <TenantsPage /> },
      { path: 'tenants/:id', element: <TenantDetailPage /> },
      { path: 'payments', element: <PaymentsPage /> },
      { path: 'plans', element: <PlansPage /> },
      { path: 'tasks', element: <TasksPage /> },
      { path: 'money', element: <MoneyPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])
