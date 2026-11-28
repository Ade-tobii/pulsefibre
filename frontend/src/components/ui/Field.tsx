import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

const control =
  'block w-full rounded-lg border border-hairline bg-surface px-3 text-sm text-ink-1 placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:opacity-60'

interface FieldProps {
  label: string
  error?: string
  hint?: ReactNode
}

function Wrapper({ id, label, error, hint, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink-1">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-critical-ink">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, FieldProps & InputHTMLAttributes<HTMLInputElement>>(
  ({ label, error, hint, className, ...rest }, ref) => {
    const id = useId()
    return (
      <Wrapper id={id} label={label} error={error} hint={hint}>
        <input
          ref={ref}
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={cn(control, 'h-10', error && 'border-critical', className)}
          {...rest}
        />
      </Wrapper>
    )
  },
)
Input.displayName = 'Input'

export const Select = forwardRef<HTMLSelectElement, FieldProps & SelectHTMLAttributes<HTMLSelectElement>>(
  ({ label, error, hint, className, children, ...rest }, ref) => {
    const id = useId()
    return (
      <Wrapper id={id} label={label} error={error} hint={hint}>
        <select
          ref={ref}
          id={id}
          aria-invalid={Boolean(error)}
          className={cn(control, 'h-10', error && 'border-critical', className)}
          {...rest}
        >
          {children}
        </select>
      </Wrapper>
    )
  },
)
Select.displayName = 'Select'

export const Textarea = forwardRef<HTMLTextAreaElement, FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ label, error, hint, className, ...rest }, ref) => {
    const id = useId()
    return (
      <Wrapper id={id} label={label} error={error} hint={hint}>
        <textarea ref={ref} id={id} rows={3} className={cn(control, 'py-2', className)} {...rest} />
      </Wrapper>
    )
  },
)
Textarea.displayName = 'Textarea'
