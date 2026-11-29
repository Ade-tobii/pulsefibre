import { cva, type VariantProps } from 'class-variance-authority'

export const buttonClass = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-brand text-on-brand hover:bg-brand-hover',
        secondary: 'border border-hairline bg-surface text-ink-1 hover:bg-surface-2',
        ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink-1',
        danger: 'bg-critical text-white hover:opacity-90',
      },
      size: {
        sm: 'min-h-9 px-3 text-sm sm:min-h-8',
        md: 'min-h-11 px-4 text-sm sm:min-h-10',
        lg: 'min-h-12 px-6 text-base',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export type ButtonVariants = VariantProps<typeof buttonClass>
