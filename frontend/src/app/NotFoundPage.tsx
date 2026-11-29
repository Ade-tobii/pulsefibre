import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/ui/Card'

export default function NotFoundPage() {
  return (
    <EmptyState title="Page not found">
      <Link to="/" className="underline">
        Back to overview
      </Link>
    </EmptyState>
  )
}
