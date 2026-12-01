import type { EtlQualityLogRow, OwnerOrderRow, SupervisorOrderRow, UserRole } from '../types/database'
import { KpiCards } from './KpiCards'

interface KpiBreakdownPanelProps {
  role: UserRole
  orders: Array<SupervisorOrderRow | OwnerOrderRow>
  qualityLogs: EtlQualityLogRow[]
  totalOrders: number
  totalNetRevenue: number
  avgKitchenPrepMins: number
  lateDeliveryPct: number
  dqScorePct: number
}

function formatIdr(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val)
}

export function KpiBreakdownPanel({
  role,
  orders,
  qualityLogs,
  totalOrders,
  totalNetRevenue,
  avgKitchenPrepMins,
  lateDeliveryPct,
  dqScorePct,
}: KpiBreakdownPanelProps) {
  let grossSum = 0
  let commissionSum = 0
  let courierSum = 0
  let prepMin = orders.length > 0 ? Infinity : 0
  let prepMax = 0
  let lateCount = 0
  const branchSet = new Set<number>()
  const shiftCounts: Record<string, number> = {
    'Lunch Peak': 0,
    'Dinner Peak': 0,
    'Off-Peak': 0,
  }

  for (const o of orders) {
    branchSet.add(o.branch_key)
    const prep = Number(o.kitchen_prep_mins) || 0
    const deliv = Number(o.courier_delivery_mins) || 0
    if (prep < prepMin) prepMin = prep
    if (prep > prepMax) prepMax = prep
    courierSum += deliv
    if (deliv > 30) lateCount += 1
    shiftCounts[o.shift_period] = (shiftCounts[o.shift_period] ?? 0) + 1
    if (role === 'owner' && 'gross_amount' in o) {
      grossSum += Number(o.gross_amount) || 0
      commissionSum += Number(o.commission_amount) || 0
    }
  }

  const avgCourierMins = totalOrders > 0 ? courierSum / totalOrders : 0

  return (
    <div className="space-y-6">
      <KpiCards
        role={role}
        totalOrders={totalOrders}
        totalNetRevenue={totalNetRevenue}
        avgKitchenPrepMins={avgKitchenPrepMins}
        lateDeliveryPct={lateDeliveryPct}
        dqScorePct={dqScorePct}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Operational & SLA Calculation Details */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
          <h3 className="font-serif text-base font-semibold text-[#0F172A]">
            Operational &amp; SLA Calculation Breakdown
          </h3>
          <p className="mt-0.5 text-xs text-[#475569]">
            Derived directly from the {totalOrders.toLocaleString('en-US')} filtered order records across{' '}
            {branchSet.size} active branch{branchSet.size === 1 ? '' : 'es'}.
          </p>

          <dl className="mt-4 divide-y divide-[#E2E8F0] text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#475569]">Kitchen Prep Range (Min / Avg / Max)</dt>
              <dd className="font-medium tabular-nums text-[#0F172A]">
                {prepMin.toFixed(1)}m / {avgKitchenPrepMins.toFixed(1)}m / {prepMax.toFixed(1)}m
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#475569]">Avg Courier Delivery Duration</dt>
              <dd className="font-medium tabular-nums text-[#0F172A]">
                {avgCourierMins.toFixed(1)} mins
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#475569]">Late Deliveries (&gt; 30 mins SLA)</dt>
              <dd className="font-medium tabular-nums text-[#DC2626]">
                {lateCount.toLocaleString('en-US')} / {totalOrders.toLocaleString('en-US')} (
                {lateDeliveryPct.toFixed(1)}%)
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-[#475569]">Shift Split (Lunch / Dinner / Off-Peak)</dt>
              <dd className="font-medium tabular-nums text-[#0F172A]">
                {shiftCounts['Lunch Peak'].toLocaleString('en-US')} /{' '}
                {shiftCounts['Dinner Peak'].toLocaleString('en-US')} /{' '}
                {shiftCounts['Off-Peak'].toLocaleString('en-US')}
              </dd>
            </div>
          </dl>

          {role === 'owner' && (
            <div className="mt-5 border-t border-[#E2E8F0] pt-4">
              <h4 className="text-xs font-semibold text-[#0F172A]">
                Financial Revenue Formula (Net = Gross − Commission)
              </h4>
              <dl className="mt-2 divide-y divide-[#E2E8F0] text-xs">
                <div className="flex items-center justify-between py-2">
                  <dt className="text-[#475569]">Total Gross Amount</dt>
                  <dd className="font-medium tabular-nums text-[#0F172A]">{formatIdr(grossSum)}</dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-[#475569]">Platform Commission</dt>
                  <dd className="font-medium tabular-nums text-[#DC2626]">
                    − {formatIdr(commissionSum)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="font-semibold text-[#0F172A]">Total Net Revenue</dt>
                  <dd className="font-semibold tabular-nums text-[#059669]">
                    {formatIdr(totalNetRevenue)}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        {/* Data Quality Score Source Details */}
        <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-6">
          <h3 className="font-serif text-base font-semibold text-[#0F172A]">
            Data Quality Score Origin ({dqScorePct.toFixed(2)}%)
          </h3>
          <p className="mt-0.5 text-xs text-[#475569]">
            Computed as the average <span className="font-medium text-[#0F172A]">dq_score_pct</span>{' '}
            across all {qualityLogs.length} source entries in{' '}
            <span className="font-medium text-[#0F172A]">etl_quality_logs</span>.
          </p>

          {qualityLogs.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#475569]">
              No rows found in etl_quality_logs.
            </div>
          ) : (
            <div className="mt-4 max-h-64 overflow-auto rounded border border-[#E2E8F0]">
              <table className="w-full min-w-[420px] border-collapse text-xs">
                <thead className="sticky top-0 bg-[#F8FAFC] text-left text-[#475569]">
                  <tr className="border-b border-[#E2E8F0]">
                    <th className="px-2.5 py-2 font-medium">Source</th>
                    <th className="px-2.5 py-2 text-right font-medium">Valid / Raw</th>
                    <th className="px-2.5 py-2 text-right font-medium">Imputed</th>
                    <th className="px-2.5 py-2 text-right font-medium">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {qualityLogs.map((log) => (
                    <tr key={log.run_id}>
                      <td className="px-2.5 py-2 font-medium text-[#0F172A]">{log.source_name}</td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-[#475569]">
                        {log.valid_row_count.toLocaleString('en-US')} /{' '}
                        {log.raw_row_count.toLocaleString('en-US')}
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums text-[#475569]">
                        {log.null_imputed.toLocaleString('en-US')}
                      </td>
                      <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-[#059669]">
                        {Number(log.dq_score_pct).toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 space-y-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#475569]">
            <div className="font-semibold text-[#0F172A]">Score Calculation Formula:</div>
            <div>
              <span className="font-semibold text-[#0F172A]">combined_orders.csv</span> (Uniqueness + Validity avg):
              <div>• Uniqueness = (raw − duplicates) / raw × 100</div>
              <div>• Validity = valid / (raw − duplicates) × 100</div>
            </div>
            <div>
              <span className="font-semibold text-[#0F172A]">kitchen_telemetry_logs.json</span> &amp;{' '}
              <span className="font-semibold text-[#0F172A]">customer_reviews.json</span> (Uniqueness):
              <div>• Score = (raw − duplicates) / raw × 100</div>
            </div>
            <div>
              <span className="font-semibold text-[#0F172A]">settlement_pdfs</span> (Timeliness &amp; Accuracy):
              <div>• Score = Matched branch-weeks / Total audited × 100</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
