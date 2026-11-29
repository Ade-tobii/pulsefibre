import type { Plan } from '@/types/api'
import { bytes } from '@/utils/format'

export function describePlan(p: Plan) {
  const parts = [p.dataCapMb ? bytes(p.dataCapMb * 1024 * 1024) : p.kind === 'topup' ? null : 'No data limit']
  if (p.durationHours) {
    const days = Math.round(p.durationHours / 24)
    parts.push(p.durationHours === 24 ? '24 hours' : p.category === 'bundle' ? `valid ${days} days` : `${days} days`)
  }
  if (p.downMbps) parts.push(`${p.downMbps} Mbps`)
  if (p.maxDevices) parts.push(`${p.maxDevices} device${p.maxDevices > 1 ? 's' : ''}`)
  return parts.filter(Boolean).join(' · ')
}
