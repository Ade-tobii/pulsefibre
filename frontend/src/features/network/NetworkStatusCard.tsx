import { useMutation, useQueryClient } from '@tanstack/react-query'
import { OctagonAlert } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Card, CardHeader } from '@/components/ui/Card'
import { api } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import type { NetworkStatus } from '@/types/api'

const MODE_LABEL = { manual: 'Manual (ISP router)', mikrotik: 'MikroTik', simulated: 'Simulated router' } as const

export function NetworkStatusCard({ status }: { status: NetworkStatus }) {
  const ok = status.health?.ok ?? false
  return (
    <Card>
      <CardHeader
        title="Network"
        subtitle={MODE_LABEL[status.mode]}
        action={ok ? <Badge tone="good">Online</Badge> : <Badge tone="critical">Unreachable</Badge>}
      />
      <p className="text-sm text-ink-2">{status.health?.message}</p>
      {status.tenantsWithSyncErrors > 0 ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-critical-ink">
          <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden />
          {status.tenantsWithSyncErrors} tenant(s) could not be updated on the router. Retrying every 5 minutes.
        </p>
      ) : null}
      {status.capabilities.liveSessions ? <SharingControl mode={status.sharingMode} /> : null}
      {status.mode === 'simulated' ? (
        <p className="mt-2 text-xs text-ink-muted">
          Demo mode: traffic is generated. Set NETWORK_MODE=manual for launch, then mikrotik once it's installed.
        </p>
      ) : null}
    </Card>
  )
}

/** Hotspot sharing on time passes: watch (flag + WhatsApp warning) or block (router drops shared traffic). */
function SharingControl({ mode }: { mode: 'watch' | 'block' }) {
  const qc = useQueryClient()
  const set = useMutation({
    mutationFn: (sharingMode: 'watch' | 'block') => api('/network/settings', { method: 'PATCH', json: { sharingMode } }),
    onSuccess: () => qc.invalidateQueries(),
  })
  return (
    <fieldset className="mt-4 border-t border-hairline pt-3">
      <legend className="text-sm font-medium">Hotspot sharing on Unlimited / Day Pass</legend>
      <div className="mt-2 inline-flex rounded-lg border border-hairline p-1 text-sm" role="radiogroup">
        {(['watch', 'block'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            disabled={set.isPending}
            onClick={() => mode !== m && set.mutate(m)}
            className={cn('rounded-md px-3 py-1 font-medium', mode === m ? 'bg-brand-soft text-ink-1' : 'text-ink-2')}
          >
            {m === 'watch' ? 'Watch only' : 'Block'}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ink-muted">
        {mode === 'watch'
          ? 'Sharing is flagged on the tenant and you get a WhatsApp warning to send. Nothing is blocked yet.'
          : "Devices connected through a tenant's hotspot get no internet. The tenant's own devices keep working."}
        {' '}Data plans and Flexi bundles may share freely.
      </p>
    </fieldset>
  )
}
