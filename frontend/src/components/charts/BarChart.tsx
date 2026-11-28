import { useId, useMemo, useState } from 'react'

export interface BarDatum {
  key: string
  label: string
  value: number
}

/** Round the axis max to a clean number: 1, 2, 2.5, 5 × 10ⁿ */
function niceMax(v: number) {
  if (v <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(v))
  const f = v / exp
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return step * exp
}

/**
 * Single-series column chart (no legend: the card title names the series).
 * Marks: ≤24px columns, 4px rounded data-end, square at the baseline, 2px gaps.
 * Optional reference line (e.g. monthly running cost) drawn as a 2px muted rule with a label.
 * Hover / focus on any column shows a tooltip; a table view carries every value.
 */
export function BarChart({
  data,
  format,
  axisFormat = format,
  reference,
  height = 180,
  ariaLabel,
  labelEvery = 1,
}: {
  data: BarDatum[]
  format: (v: number) => string
  axisFormat?: (v: number) => string
  reference?: { value: number; label: string }
  height?: number
  ariaLabel: string
  labelEvery?: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)
  const tableId = useId()

  const max = useMemo(
    () => niceMax(Math.max(...data.map((d) => d.value), reference?.value ?? 0)),
    [data, reference],
  )
  const ticks = [0, max / 2, max]
  const pct = (v: number) => `${(v / max) * 100}%`
  const active = hover !== null ? data[hover] : undefined

  return (
    <div>
      <div className="flex gap-2" style={{ height }}>
        {/* y axis */}
        <div className="relative w-12 shrink-0 text-right text-[11px] tabular-nums text-ink-muted" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: pct(t) }}>
              {axisFormat(t)}
            </span>
          ))}
        </div>

        <div className="relative flex-1" role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
          {/* gridlines */}
          {ticks.map((t) => (
            <div
              key={t}
              aria-hidden
              className={t === 0 ? 'absolute inset-x-0 h-px bg-baseline' : 'absolute inset-x-0 h-px bg-hairline'}
              style={{ bottom: pct(t) }}
            />
          ))}

          {reference ? (
            <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10" style={{ bottom: pct(reference.value) }}>
              <div className="h-0.5 bg-ink-muted" />
              <span className="absolute right-0 bottom-1 rounded bg-surface/90 px-1 text-[11px] text-ink-2">{reference.label}</span>
            </div>
          ) : null}

          {/* columns */}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {data.map((d, i) => (
              <button
                key={d.key}
                type="button"
                aria-label={`${d.label}: ${format(d.value)}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="group relative flex h-full flex-1 items-end justify-center focus-visible:outline-offset-0"
              >
                <span
                  className="block w-full max-w-6 rounded-t-[4px] bg-series-1 transition-opacity group-hover:opacity-80"
                  style={{ height: d.value > 0 ? `max(2px, ${pct(d.value)})` : 0 }}
                />
              </button>
            ))}
          </div>

          {active && hover !== null ? (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-md border border-hairline bg-surface px-2 py-1 text-xs whitespace-nowrap text-ink-1 shadow-md"
              style={{
                left: `${((hover + 0.5) / data.length) * 100}%`,
                bottom: `calc(${pct(active.value)} + 8px)`,
              }}
            >
              <span className="text-ink-2">{active.label}</span> <span className="font-semibold">{format(active.value)}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* x labels */}
      <div className="ml-14 flex gap-0.5 text-[11px] text-ink-muted" aria-hidden>
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 truncate text-center">
            {i % labelEvery === 0 || i === data.length - 1 ? d.label : ''}
          </span>
        ))}
      </div>

      <button
        type="button"
        className="mt-2 text-xs text-ink-2 underline-offset-2 hover:underline"
        aria-expanded={showTable}
        aria-controls={tableId}
        onClick={() => setShowTable((s) => !s)}
      >
        {showTable ? 'Hide table' : 'View as table'}
      </button>
      {showTable ? (
        <table id={tableId} className="mt-2 w-full text-sm">
          <tbody className="divide-y divide-hairline">
            {data.map((d) => (
              <tr key={d.key}>
                <td className="py-1 text-ink-2">{d.label}</td>
                <td className="py-1 text-right tabular-nums">{format(d.value)}</td>
              </tr>
            ))}
            {reference ? (
              <tr>
                <td className="py-1 text-ink-2">{reference.label}</td>
                <td className="py-1 text-right tabular-nums">{format(reference.value)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      ) : null}
    </div>
  )
}
