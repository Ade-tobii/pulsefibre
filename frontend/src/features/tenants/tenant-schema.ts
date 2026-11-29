import { z } from 'zod'

// Mirrors backend Joi rules in tenants.routes.js
export const tenantSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter their name').max(120),
  flatLabel: z.string().trim().min(1, 'Which flat?').max(40),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number'),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email')]).optional(),
  notes: z.string().max(2000).optional(),
})

export type TenantFormValues = z.infer<typeof tenantSchema>
