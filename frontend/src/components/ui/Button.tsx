import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'
import { buttonClass, type ButtonVariants } from './button-styles'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & ButtonVariants & { loading?: boolean }

export function Button({ className, variant, size, loading, children, disabled, type = 'button', ...rest }: Props) {
  return (
    <button type={type} className={cn(buttonClass({ variant, size }), className)} disabled={disabled || loading} {...rest}>
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
      ) : null}
      {children}
    </button>
  )
}
