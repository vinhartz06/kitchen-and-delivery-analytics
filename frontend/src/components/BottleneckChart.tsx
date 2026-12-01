import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { SupervisorOrderRow } from '../types/database'

interface BottleneckChartProps {
  orders: SupervisorOrderRow[]
}

export function BottleneckChart({ orders }: BottleneckChartProps) {
  const byHour = new Map<number, { prepSum: number; delivSum: number; count: number }>()

  for (const row of orders) {
    const entry = byHour.get(row.order_hour) ?? { prepSum: 0, delivSum: 0, count: 0 }
    entry.prepSum += Number(row.kitchen_prep_mins) || 0
    entry.delivSum += Number(row.courier_delivery_mins) || 0
    entry.count += 1
    byHour.set(row.order_hour, entry)
  }

  const data = Array.from(byHour.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([hour, agg]) => ({
      hourLabel: `${String(hour).padStart(2, '0')}:00`,
      kitchenPrep: Number((agg.prepSum / agg.count).toFixed(1)),
      courierDelivery: Number((agg.delivSum / agg.count).toFixed(1)),
      orders: agg.count,
    }))

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
      <div className="mb-4">
        <h3 className="font-serif text-base font-semibold text-[#0F172A]">
          Kitchen vs. Courier Bottleneck by Hour
        </h3>
        <p className="mt-0.5 text-xs text-[#475569]">
          Average kitchen prep duration vs. courier delivery duration (minutes) across operating hours.
        </p>
      </div>

      {data.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-[#475569]">
          No order records match the active filters.
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="hourLabel"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                unit="m"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '6px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar
                dataKey="kitchenPrep"
                name="Kitchen Prep (min)"
                stackId="a"
                fill="#1E3A8A"
                radius={[0, 0, 0, 0]}
              />
              <Bar
                dataKey="courierDelivery"
                name="Courier Delivery (min)"
                stackId="a"
                fill="#64748B"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
