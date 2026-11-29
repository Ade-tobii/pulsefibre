import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Field'
import type { Tenant } from '@/types/api'
import type { TenantInput } from './api'
import { tenantSchema, type TenantFormValues } from './tenant-schema'

export function TenantForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Partial<Tenant>
  submitLabel: string
  onSubmit: (input: TenantInput) => Promise<unknown>
}) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TenantFormValues>({
    resolver: zodResolver(tenantSchema),
    defaultValues: {
      fullName: initial?.fullName ?? '',
      flatLabel: initial?.flatLabel ?? '',
      phone: initial?.phone ?? '',
      email: initial?.email ?? '',
      notes: initial?.notes ?? '',
    },
  })

  const submit = handleSubmit(async (v) => {
    try {
      await onSubmit({ ...v, email: v.email || null, notes: v.notes || null })
    } catch (e) {
      setError('root', { message: e instanceof Error ? e.message : 'Could not save' })
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Input label="Full name" autoComplete="off" error={errors.fullName?.message} {...register('fullName')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Flat" placeholder="e.g. Flat 3" error={errors.flatLabel?.message} {...register('flatLabel')} />
        <Input label="WhatsApp number" inputMode="tel" placeholder="0803 123 4567" error={errors.phone?.message} {...register('phone')} />
      </div>
      <Input label="Email (optional)" type="email" error={errors.email?.message} {...register('email')} />
      <Textarea label="Notes (optional)" {...register('notes')} />
      {errors.root ? (
        <p role="alert" className="text-sm text-critical-ink">
          {errors.root.message}
        </p>
      ) : null}
      <Button type="submit" loading={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  )
}
