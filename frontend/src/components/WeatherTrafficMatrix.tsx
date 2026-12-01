import type { SupervisorOrderRow } from '../types/database'

interface WeatherTrafficMatrixProps {
  orders: SupervisorOrderRow[]
}

const TRAFFIC_ORDER = ['Low', 'Medium', 'High', 'Jam']

function cellTone(avgMins: number | null): string {
  if (avgMins === null) return 'bg-[#F8FAFC] text-[#94A3B8]'
  if (avgMins > 30) return 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
  if (avgMins >= 24) return 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
  return 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
}

export function WeatherTrafficMatrix({ orders }: WeatherTrafficMatrixProps) {
  const weathers = Array.from(new Set(orders.map((o) => o.weather_condition))).sort()
  const traffics = Array.from(new Set(orders.map((o) => o.traffic_density))).sort((a, b) => {
    const ia = TRAFFIC_ORDER.indexOf(a)
    const ib = TRAFFIC_ORDER.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
  })

  const buckets = new Map<string, { sum: number; count: number }>()
  for (const o of orders) {
    const key = `${o.weather_condition}__${o.traffic_density}`
    const cur = buckets.get(key) ?? { sum: 0, count: 0 }
    cur.sum += Number(o.courier_delivery_mins) || 0
    cur.count += 1
    buckets.set(key, cur)
  }

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-serif text-base font-semibold text-[#0F172A]">
            Weather &amp; Traffic Impact Heatmap
          </h3>
          <p className="mt-0.5 text-xs text-[#475569]">
            Average courier delivery duration (mins) across weather and traffic conditions.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[#475569]">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#ECFDF5] border border-[#A7F3D0]" />
          <span>&lt;24m</span>
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FFFBEB] border border-[#FDE68A]" />
          <span>24–30m</span>
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FEF2F2] border border-[#FECACA]" />
          <span>&gt;30m SLA</span>
        </div>
      </div>

      {weathers.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-[#475569]">
          No environmental data for current filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-[#475569]">
                <th className="py-2 pr-3 font-medium">Weather \ Traffic</th>
                {traffics.map((t) => (
                  <th key={t} className="px-2 py-2 text-center font-medium">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {weathers.map((w) => (
                <tr key={w}>
                  <td className="py-2.5 pr-3 font-medium text-[#0F172A]">{w}</td>
                  {traffics.map((t) => {
                    const b = buckets.get(`${w}__${t}`)
                    const avg = b ? b.sum / b.count : null
                    return (
                      <td key={t} className="p-1.5 text-center">
                        <div
                          className={`rounded border px-2 py-2 tabular-nums ${cellTone(avg)}`}
                          title={b ? `${b.count} orders` : 'No orders'}
                        >
                          <div className="font-semibold">
                            {avg !== null ? `${avg.toFixed(1)}m` : '—'}
                          </div>
                          {b && (
                            <div className="text-[10px] opacity-80">{b.count} orders</div>
                          )}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
