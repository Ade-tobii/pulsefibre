import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { Spinner } from '@/components/ui/Card'
import { useAuth } from '@/features/auth/AuthProvider'
import { useOverview } from '@/features/network/api'
import { cn } from '@/lib/cn'

const NAV = [
  { to: '/', label: 'Overview', icon: '◧', end: true },
  { to: '/tenants', label: 'Tenants', icon: '☺' },
  { to: '/payments', label: 'Payments', icon: '₦' },
  { to: '/tasks', label: 'Router tasks', icon: '✓', badge: 'tasks' as const },
  { to: '/plans', label: 'Plans', icon: '☰' },
  { to: '/money', label: 'Money', icon: '↗' },
]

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
  const { data: overview } = useOverview()
  const location = useLocation()
  const pendingTasks = overview?.pendingTasks ?? 0

  useEffect(() => setMenuOpen(false), [location.pathname])

  const nav = (
    <nav aria-label="Main" className="space-y-1">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive ? 'bg-brand-soft text-ink-1' : 'text-ink-2 hover:bg-surface-2 hover:text-ink-1',
            )
          }
        >
          <span aria-hidden className="w-4 text-center">
            {item.icon}
          </span>
          {item.label}
          {item.badge === 'tasks' && pendingTasks > 0 ? (
            <span className="ml-auto rounded-full bg-critical px-1.5 text-xs font-semibold text-white">{pendingTasks}</span>
          ) : null}
        </NavLink>
      ))}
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
        <button type="button" onClick={logout} className="font-medium text-ink-2 hover:text-ink-1">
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
        <div className="flex-1">{nav}</div>
        {footer}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-hairline bg-surface px-4 py-3 lg:hidden">
        <Logo />
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((o) => !o)}
          className="relative rounded-lg border border-hairline px-3 py-1.5 text-sm font-medium"
        >
          Menu
          {pendingTasks > 0 ? <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-critical" aria-label="pending tasks" /> : null}
        </button>
      </header>
      {menuOpen ? (
        <div id="mobile-menu" className="sticky top-14 z-20 space-y-4 border-b border-hairline bg-surface p-4 shadow-md lg:hidden">
          {nav}
          {footer}
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 sm:px-6 lg:py-8">
        <Suspense fallback={<Spinner />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
