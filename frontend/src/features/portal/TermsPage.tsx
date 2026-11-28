import { Link } from 'react-router-dom'
import { Logo } from '@/components/Logo'
import { TermsContent } from './TermsContent'

/** Public terms page (also reachable before login through the router's walled garden). */
export default function TermsPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-6">
        <Logo />
      </div>
      <div className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
        <TermsContent />
      </div>
      <p className="mt-4 text-center text-sm">
        <Link to="/join" className="underline">
          See plans
        </Link>
        {' · '}
        <Link to="/my/login" className="underline">
          My account
        </Link>
      </p>
    </main>
  )
}
