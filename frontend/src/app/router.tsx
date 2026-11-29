import { createBrowserRouter } from 'react-router-dom'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { RootLayout } from '@/layouts/RootLayout'
import { lazyPages } from './route-preload'

export const router = createBrowserRouter([
  { path: '/login', element: <lazyPages.Login /> },
  // Tenant self-service portal (separate login, no admin access)
  { path: '/my/login', element: <lazyPages.PortalLogin /> },
  { path: '/my', element: <lazyPages.PortalDashboard /> },
  { path: '/join', element: <lazyPages.Join /> },
  { path: '/terms', element: <lazyPages.Terms /> }, // public: plans for people who aren't customers yet
  {
    element: (
      <ProtectedRoute>
        <RootLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <lazyPages.Overview /> },
      { path: 'tenants', element: <lazyPages.Tenants /> },
      { path: 'tenants/:id', element: <lazyPages.TenantDetail /> },
      { path: 'payments', element: <lazyPages.Payments /> },
      { path: 'plans', element: <lazyPages.Plans /> },
      { path: 'tasks', element: <lazyPages.Tasks /> },
      { path: 'money', element: <lazyPages.Money /> },
      { path: '*', element: <lazyPages.NotFound /> },
    ],
  },
])
