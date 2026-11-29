import {
  CheckSquare,
  CreditCard,
  Layers,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { preloadRoute } from '@/app/route-preload'
import { Logo } from '@/components/Logo'
import { Spinner } from '@/components/ui/Card'
import { useAuth } from '@/features/auth/auth-context'
import { usePendingTaskCount } from '@/features/network/api'
import { cn } from '@/lib/cn'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/tenants', label: 'Tenants', icon: Users },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/tasks', label: 'Router tasks', icon: CheckSquare, badge: 'tasks' as const },
  { to: '/plans', label: 'Plans', icon: Layers },
  { to: '/money', label: 'Money', icon: Wallet },
]

const BOTTOM_NAV = [NAV[0]!, NAV[1]!, NAV[2]!, NAV[5]!]

type Theme = 'system' | 'light' | 'dark'

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return (localStorage.getItem('pf_theme') as Theme) || 'system'
    } catch {
      return 'system'
    }
  })
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', theme)
    try {
      localStorage.setItem('pf_theme', theme)
    } catch {
      /* ignore */
    }
  }, [theme])
  return [theme, setTheme]
}

export function RootLayout() {
  const { admin, logout } = useAuth()
  const [theme, setTheme] = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)
  const { data: pendingTasks = 0 } = usePendingTaskCount()
  const location = useLocation()
  const moreActive = location.pathname.startsWith('/tasks') || location.pathname.startsWith('/plans')

  const nav = (onItemClick?: () => void) => (
    <nav aria-label="Main" className="space-y-1">
      {NAV.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onItemClick}
            onMouseEnter={() => preloadRoute(item.to)}
            onFocus={() => preloadRoute(item.to)}
            className={({ isActive }) =>
              cn(
                'flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive ? 'bg-brand-soft text-ink-1' : 'text-ink-2 hover:bg-surface-2 hover:text-ink-1',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            {item.label}
            {item.badge === 'tasks' && pendingTasks > 0 ? (
              <span className="ml-auto rounded-full bg-critical px-1.5 py-0.5 text-xs leading-none font-semibold text-white">
                {pendingTasks}
              </span>
            ) : null}
          </NavLink>
        )
      })}
    </nav>
  )

  const footer = (
    <div className="space-y-3 border-t border-hairline pt-4 text-sm">
      <label className="flex items-center justify-between gap-2 text-ink-2">
        Theme
        <select
          value={theme}
          onChange={(e) => setTheme(e.target.value as Theme)}
          className="rounded-md border border-hairline bg-surface px-2 py-1 text-ink-1"
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-ink-2" title={admin?.email}>
          {admin?.name}
        </span>
        <button
          type="button"
          onClick={logout}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 font-medium text-ink-2 hover:bg-surface-2 hover:text-ink-1"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden />
          Log out
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-dvh lg:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-hairline bg-surface p-4 lg:flex">
        <Logo />
        <div className="flex-1">{nav()}</div>
        {footer}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-hairline bg-surface px-4 py-3 lg:hidden">
        <Logo />
        <span className="truncate text-xs text-ink-muted">{admin?.name}</span>
      </header>

      {/* Mobile "More" drawer above bottom navigation */}
      {menuOpen ? (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div
            id="mobile-menu"
            role="dialog"
            aria-label="More options"
            onClick={(e) => e.stopPropagation()}
            className="space-y-4 rounded-t-2xl border-t border-hairline bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">More</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink-1"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            {nav(() => setMenuOpen(false))}
            {footer}
          </div>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 pb-24 sm:px-6 lg:py-8 lg:pb-8">
        <Suspense fallback={<Spinner />}>
          <Outlet />
        </Suspense>
      </main>

      {/* Sticky mobile bottom navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {BOTTOM_NAV.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMenuOpen(false)}
              onMouseEnter={() => preloadRoute(item.to)}
              onFocus={() => preloadRoute(item.to)}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-brand' : 'text-ink-2 hover:text-ink-1',
                )
              }
            >
              <Icon className="h-5 w-5" aria-hidden />
              <span className="truncate">{item.label}</span>
            </NavLink>
          )
        })}
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((o) => !o)}
          className={cn(
            'relative flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors',
            menuOpen || moreActive ? 'text-brand' : 'text-ink-2 hover:text-ink-1',
          )}
        >
          <span className="relative">
            <MoreHorizontal className="h-5 w-5" aria-hidden />
            {pendingTasks > 0 ? (
              <span className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-critical" aria-label="Pending router tasks" />
            ) : null}
          </span>
          <span>More</span>
        </button>
      </nav>
    </div>
  )
}
