import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, ErrorState, PageHeader, Spinner } from '@/components/ui/Card'
import { cn } from '@/lib/cn'
import { relative } from '@/utils/format'
import { useCompleteTask, useNetworkStatus, useRouterTasks } from './api'

export default function TasksPage() {
  const [tab, setTab] = useState<'pending' | 'done'>('pending')
  const { data, isPending, error, refetch } = useRouterTasks(tab)
  const { data: network } = useNetworkStatus()
  const complete = useCompleteTask()
  const tasks = data?.data ?? []

  return (
    <>
      <PageHeader
        title="Router tasks"
        subtitle={
          network?.mode === 'manual'
            ? 'In manual mode you apply access changes on your ISP router yourself. Tick each one off when done.'
            : 'With the MikroTik connected, access changes happen automatically. Old manual tasks are kept here for reference.'
        }
      />
      <div role="tablist" className="mb-4 inline-flex rounded-lg border border-hairline bg-surface p-1 text-sm">
        {(['pending', 'done'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('rounded-md px-3 py-1.5 font-medium', tab === t ? 'bg-brand-soft text-ink-1' : 'text-ink-2')}
          >
            {t === 'pending' ? 'To do' : 'Done'}
          </button>
        ))}
      </div>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : tasks.length === 0 ? (
        <EmptyState title={tab === 'pending' ? 'Nothing to do on the router' : 'No completed tasks yet'} />
      ) : (
        <div className="space-y-4">
          {tasks.map((task) => (
            <Card key={task.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    {task.action === 'allow' ? <Badge tone="good">Allow</Badge> : <Badge tone="critical">Block</Badge>}
                    <h2 className="font-semibold">{task.title}</h2>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {relative(task.createdAt)}
                    {task.tenant ? (
                      <>
                        {' · '}
                        <Link to={`/tenants/${task.tenant.id}`} className="underline">
                          {task.tenant.fullName}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
              </div>
              <pre className="mt-3 rounded-lg bg-surface-2 p-3 font-sans text-sm whitespace-pre-wrap text-ink-1">{task.instructions}</pre>
              {task.status === 'pending' ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    loading={complete.isPending && complete.variables?.id === task.id}
                    onClick={() => complete.mutate({ id: task.id, status: 'done' })}
                  >
                    ✓ Done on the router
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => complete.mutate({ id: task.id, status: 'dismissed' })}>
                    Dismiss
                  </Button>
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
