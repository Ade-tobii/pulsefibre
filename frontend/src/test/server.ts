import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import type { Plan } from '@/types/api'

const base: Omit<Plan, 'id' | 'code' | 'name' | 'kind' | 'category' | 'priceNaira' | 'sortOrder'> = {
  description: null,
  durationHours: 720,
  dataCapMb: null,
  downMbps: 10,
  upMbps: 3,
  maxDevices: 3,
  requiresMetering: false,
  isActive: true,
  sellable: true,
}

export const plans: Plan[] = [
  { ...base, id: 'p-day', code: 'day-pass', name: 'Day Pass', kind: 'day_pass', category: 'time', priceNaira: 500, durationHours: 24, maxDevices: 1, sortOrder: 10 },
  { ...base, id: 'p-lite', code: 'lite-10gb', name: 'Lite', kind: 'data', category: 'monthly_data', priceNaira: 3500, dataCapMb: 10240, requiresMetering: true, sellable: false, sortOrder: 20 },
  { ...base, id: 'p-flexi', code: 'flexi-20gb', name: 'Flexi 20GB', kind: 'data', category: 'bundle', priceNaira: 6000, durationHours: 2160, dataCapMb: 20480, requiresMetering: true, sellable: false, sortOrder: 80 },
  { ...base, id: 'p-unl', code: 'unlimited', name: 'Unlimited', kind: 'unlimited', category: 'time', priceNaira: 10000, sortOrder: 40 },
]

export const handlers = [http.get('*/api/v1/plans', () => HttpResponse.json({ data: plans }))]

export const server = setupServer(...handlers)
