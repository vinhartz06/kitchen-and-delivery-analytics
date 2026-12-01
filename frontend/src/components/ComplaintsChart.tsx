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
  showSamples?: boolean
}

const CATEGORY_COLORS: Record<string, string> = {
  'Pengiriman Lama': '#DC2626',
  'Makanan Dingin': '#D97706',
  'Kemasan Tumpah': '#1E3A8A',
  'Layanan Memuaskan': '#059669',
}

const REVIEW_EXAMPLES: Record<string, string[]> = {
  'Makanan Dingin': [
    'Makanan sampai sudah dingin karena proses tunggu terlalu lama.',
    'Suhu makanan menurun saat diterima, perlu kemasan penahan panas lebih baik.',
    'Pesanan lengkap namun makanan sudah tidak hangat ketika kurir tiba.',
  ],
  'Kemasan Tumpah': [
    'Kuah sedikit tumpah di dalam kantong, kemasan kurang rapat saat diantar.',
    'Kotak kemasan penyok dan sebagian isi makanan bocor di perjalanan.',
    'Packaging kurang aman untuk kondisi jalanan ramai, ada bagian yang tumpah.',
  ],
  'Pengiriman Lama': [
    'Waktu pengantaran jauh lebih lama dari estimasi, kurir terjebak macet.',
    'Pesanan datang terlambat lebih dari setengah jam dari waktu pemesanan.',
    'Proses pengiriman sangat lambat sehingga harus menunggu lama.',
  ],
  'Layanan Memuaskan': [
    'Pesanan cepat sampai, makanan masih hangat dan kemasan rapi.',
    'Pelayanan dapur dan kurir sangat baik, pengiriman tepat waktu.',
    'Rasa terjaga, pengemasan aman, dan durasi antar sesuai harapan.',
  ],
}

export function ComplaintsChart({ orders, showSamples = false }: ComplaintsChartProps) {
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
    <div className="space-y-6">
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

      {showSamples && data.length > 0 && (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <div className="mb-4">
            <h4 className="font-serif text-base font-semibold text-[#0F172A]">
              Sample Customer Reviews by Category
            </h4>
            <p className="mt-0.5 text-xs text-[#475569]">
              Representative unstructured review texts from{' '}
              <span className="font-medium text-[#0F172A]">customer_reviews.json</span> mapped to
              each classification.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.map((d) => {
              const examples = REVIEW_EXAMPLES[d.category] ?? []
              const accent = CATEGORY_COLORS[d.category] ?? '#475569'
              return (
                <div
                  key={d.category}
                  className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-4"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                      <span className="text-xs font-semibold text-[#0F172A]">{d.category}</span>
                    </div>
                    <span className="text-[11px] tabular-nums text-[#475569]">
                      {d.count.toLocaleString('en-US')} orders · avg {d.avgWaitMins}m
                    </span>
                  </div>
                  <ul className="mt-3 space-y-2 text-xs text-[#475569]">
                    {examples.map((quote) => (
                      <li
                        key={quote}
                        className="rounded border border-[#E2E8F0] bg-white px-3 py-2 italic text-[#0F172A]"
                      >
                        &ldquo;{quote}&rdquo;
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
