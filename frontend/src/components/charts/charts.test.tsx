import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BarChart } from './BarChart'
import { Meter } from './Meter'

describe('Meter', () => {
  test('exposes value to assistive tech and switches to warning at 80%', () => {
    const { container } = render(<Meter value={85} max={100} label="Data used" valueText="8.5 GB of 10 GB" />)
    const meter = screen.getByRole('meter', { name: 'Data used' })
    expect(meter).toHaveAttribute('aria-valuetext', '8.5 GB of 10 GB')
    expect(container.querySelector('.bg-warning')).not.toBeNull()
  })
})

describe('BarChart', () => {
  const data = [
    { key: 'a', label: 'Oct', value: 20000 },
    { key: 'b', label: 'Nov', value: 60000 },
  ]
  test('hover shows a tooltip and the table view lists every value', async () => {
    render(<BarChart ariaLabel="Revenue" data={data} format={(v) => `₦${v}`} reference={{ value: 32000, label: 'Running cost' }} />)
    await userEvent.hover(screen.getByRole('button', { name: 'Nov: ₦60000' }))
    expect(screen.getByRole('tooltip')).toHaveTextContent('Nov ₦60000')

    await userEvent.click(screen.getByRole('button', { name: /view as table/i }))
    expect(screen.getByRole('table')).toHaveTextContent('Oct₦20000')
    expect(screen.getByRole('table')).toHaveTextContent('Running cost₦32000')
  })
})
