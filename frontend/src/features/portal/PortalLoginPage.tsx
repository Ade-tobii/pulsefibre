import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { tenantTokenStore } from '@/lib/api-client'
import { portalApi } from './api'

export default function PortalLoginPage() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (tenantTokenStore.get()) return <Navigate to="/my" replace />

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Logo />
          <p className="text-sm text-ink-2">Check your data, plan and expiry date</p>
        </div>
        <form
          noValidate
          className="space-y-4 rounded-2xl border border-hairline bg-surface p-6"
          onSubmit={async (e) => {
            e.preventDefault()
            setError(null)
            setBusy(true)
            try {
              const r = await portalApi.login(username, password)
              tenantTokenStore.set(r.data.token)
              navigate('/my', { replace: true })
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not sign in')
            } finally {
              setBusy(false)
            }
          }}
        >
          <h1 className="text-lg font-semibold">My account</h1>
          <Input
            label="Username"
            autoComplete="username"
            autoCapitalize="none"
            placeholder="e.g. flat-2-ada"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error ? (
            <p role="alert" className="text-sm text-critical-ink">
              {error}
            </p>
          ) : null}
          <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!username || !password}>
            Sign in
          </Button>
          <p className="text-center text-xs text-ink-muted">Same username and password you use to connect to the Wi-Fi.</p>
        </form>
      </div>
    </main>
  )
}
