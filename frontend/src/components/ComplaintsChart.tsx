import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { SupervisorOrderRow } from '../types/database'

interface ComplaintsChartProps {
  orders: SupervisorOrderRow[]
}

const CATEGORY_COLORS: Record<string, string> = {
  'Pengiriman Lama': '#DC2626',
  'Makanan Dingin': '#D97706',
  'Kemasan Tumpah': '#1E3A8A',
  'Layanan Memuaskan': '#059669',
}

export function ComplaintsChart({ orders }: ComplaintsChartProps) {
  const agg = new Map<string, { count: number; waitSum: number }>()

  for (const o of orders) {
    const cat = o.complaint_category || 'Layanan Memuaskan'
    const entry = agg.get(cat) ?? { count: 0, waitSum: 0 }
    entry.count += 1
    entry.waitSum += (Number(o.kitchen_prep_mins) || 0) + (Number(o.courier_delivery_mins) || 0)
    agg.set(cat, entry)
  }

  const total = Math.max(orders.length, 1)
  const data = Array.from(agg.entries())
    .map(([category, v]) => ({
      category,
      count: v.count,
      sharePct: Number(((v.count / total) * 100).toFixed(1)),
      avgWaitMins: Number((v.waitSum / v.count).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count)

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
      <div className="mb-4">
        <h3 className="font-serif text-base font-semibold text-[#0F172A]">
          Customer Complaint Distribution &amp; Avg Wait Time
        </h3>
        <p className="mt-0.5 text-xs text-[#475569]">
          Review text classification paired with average total wait time (prep + delivery).
        </p>
      </div>

      {data.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-[#475569]">
          No review records match the active filters.
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="h-64 lg:col-span-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={125}
                  tick={{ fontSize: 11, fill: '#0F172A' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Orders" radius={[0, 4, 4, 0]}>
                  {data.map((entry) => (
                    <Cell
                      key={entry.category}
                      fill={CATEGORY_COLORS[entry.category] ?? '#475569'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2.5 lg:col-span-2">
            {data.map((d) => (
              <div
                key={d.category}
                className="flex items-center justify-between rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-xs"
              >
                <div>
                  <div className="font-medium text-[#0F172A]">{d.category}</div>
                  <div className="text-[#475569] tabular-nums">
                    {d.count.toLocaleString('en-US')} orders ({d.sharePct}%)
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold tabular-nums text-[#0F172A]">
                    {d.avgWaitMins} min
                  </div>
                  <div className="text-[11px] text-[#475569]">avg wait</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
