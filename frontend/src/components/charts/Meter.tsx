import { cn } from '@/lib/cn'

/**
 * Horizontal meter. The fill carries severity (accent → warning → critical);
 * the track is a lighter step of the accent ramp. A text label always states the value.
 */
export function Meter({
  value,
  max,
  label,
  valueText,
  warnAt = 0.8,
  size = 'md',
}: {
  value: number
  max: number
  label: string
  valueText: string
  warnAt?: number
  size?: 'sm' | 'md'
}) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0
  const fill = ratio >= 1 ? 'bg-critical' : ratio >= warnAt ? 'bg-warning' : 'bg-series-1'
  return (
    <div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
        aria-valuetext={valueText}
        className={cn('w-full overflow-hidden rounded-full bg-series-1-track', size === 'sm' ? 'h-1.5' : 'h-2.5')}
      >
        <div className={cn('h-full rounded-full transition-[width]', fill)} style={{ width: `${ratio * 100}%` }} />
      </div>
      {size === 'md' ? <p className="mt-1.5 text-xs text-ink-2">{valueText}</p> : null}
    </div>
  )
}
