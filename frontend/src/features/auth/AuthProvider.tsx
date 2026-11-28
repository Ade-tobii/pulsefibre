import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, tokenStore } from '@/lib/api-client'
import type { Admin } from '@/types/api'

interface AuthState {
  admin: Admin | null
  status: 'loading' | 'authenticated' | 'anonymous'
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [admin, setAdmin] = useState<Admin | null>(null)
  const [status, setStatus] = useState<AuthState['status']>(tokenStore.get() ? 'loading' : 'anonymous')

  const logout = useCallback(() => {
    tokenStore.clear()
    setAdmin(null)
    setStatus('anonymous')
    qc.clear()
  }, [qc])

  useEffect(() => {
    if (!tokenStore.get()) return
    api<Admin>('/auth/me')
      .then((r) => {
        setAdmin(r.data)
        setStatus('authenticated')
      })
      .catch(logout)
  }, [logout])

  useEffect(() => {
    window.addEventListener('auth:logout', logout)
    return () => window.removeEventListener('auth:logout', logout)
  }, [logout])

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; admin: Admin }>('/auth/login', { method: 'POST', json: { email, password } })
    tokenStore.set(r.data.token)
    setAdmin(r.data.admin)
    setStatus('authenticated')
  }, [])

  const value = useMemo(() => ({ admin, status, login, logout }), [admin, status, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
