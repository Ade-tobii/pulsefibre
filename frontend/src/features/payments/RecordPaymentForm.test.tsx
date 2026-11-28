import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/render'
import type { Subscription } from '@/types/api'
import { RecordPaymentForm } from './RecordPaymentForm'

const active: Subscription = {
  id: 's1',
  tenantId: 't1',
  planId: 'p-unl',
  status: 'active',
  startsAt: '2026-11-01T10:00:00Z',
  endsAt: '2026-12-01T10:00:00Z',
  planName: 'Unlimited',
  planKind: 'unlimited',
  priceNaira: 10000,
  dataCapBytes: null,
  bytesUsed: 0,
  downMbps: 10,
  upMbps: 3,
  maxDevices: 3,
  endedAt: null,
  endedReason: null,
}

describe('RecordPaymentForm', () => {
  test('prefills the plan price, sends a queued renewal and shows the WhatsApp receipt', async () => {
    let sent: Record<string, unknown> | undefined
    server.use(
      http.post('*/api/v1/payments', async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          {
            data: {
              outcome: 'scheduled',
              payment: { id: 'pay1', amountNaira: 10000 },
              subscription: { ...active, id: 's2', status: 'scheduled', startsAt: active.endsAt, endsAt: '2026-12-31T10:00:00Z' },
              sync: null,
              receiptWhatsappLink: 'https://wa.me/2348031234567?text=hi',
            },
          },
          { status: 201 },
        )
      }),
    )
    renderWithProviders(<RecordPaymentForm tenantId="t1" tenantName="Ada" activeSubscription={active} />)

    await userEvent.click(await screen.findByRole('radio', { name: /unlimited/i }))
    expect(screen.getByLabelText(/amount received/i)).toHaveValue('10000')
    // Renewal defaults to "after the current plan ends"
    expect(screen.getByRole('radio', { name: /after the current plan ends/i })).toBeChecked()

    await userEvent.type(screen.getByLabelText(/transfer reference/i), 'GTB-123')
    await userEvent.click(screen.getByRole('button', { name: /record payment/i }))

    expect(await screen.findByText(/payment recorded/i)).toBeInTheDocument()
    expect(screen.getByText(/is queued/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /send receipt on whatsapp/i })).toHaveAttribute('href', expect.stringContaining('wa.me'))
    expect(sent).toMatchObject({ tenantId: 't1', planId: 'p-unl', amountNaira: 10000, startMode: 'after_current', reference: 'GTB-123' })
  })

  test('plans are grouped by category; data plans are disabled until metering is available', async () => {
    renderWithProviders(<RecordPaymentForm tenantId="t1" tenantName="Ada" activeSubscription={null} />)
    const flexi = await screen.findByRole('group', { name: /flexi bundles/i })
    expect(within(flexi).getByRole('radio', { name: /flexi 20gb/i })).toBeDisabled()
    expect(within(flexi).getByText(/valid 90 days/i)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: /time passes/i })).getAllByRole('radio')).toHaveLength(2)
    expect(await screen.findByRole('radio', { name: /lite/i })).toBeDisabled()
    expect(screen.getAllByText(/available once the mikrotik is connected/i)).toHaveLength(2)
  })

  test('shows a duplicate-reference error on the reference field', async () => {
    server.use(
      http.post('*/api/v1/payments', () =>
        HttpResponse.json({ error: { code: 'DUPLICATE_PAYMENT', message: 'A payment with this reference was already recorded' } }, { status: 409 }),
      ),
    )
    renderWithProviders(<RecordPaymentForm tenantId="t1" tenantName="Ada" activeSubscription={null} />)
    await userEvent.click(await screen.findByRole('radio', { name: /day pass/i }))
    await userEvent.type(screen.getByLabelText(/transfer reference/i), 'DUP')
    await userEvent.click(screen.getByRole('button', { name: /record payment/i }))
    expect(await screen.findByText(/already recorded/i)).toBeInTheDocument()
  })
})
