import terms from './terms.json'

export const TERMS_VERSION = terms.version

export function TermsContent({ compact = false }: { compact?: boolean }) {
  return (
    <div className="space-y-4 text-sm">
      {!compact ? <h1 className="text-2xl font-semibold tracking-tight">{terms.title}</h1> : null}
      <p className="text-ink-2">{terms.intro}</p>
      {terms.sections.map((s) => (
        <section key={s.heading}>
          <h2 className="font-semibold">{s.heading}</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">
            {s.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-ink-muted">
        {terms.contact} · Version {terms.version}
      </p>
    </div>
  )
}
