import { useState } from 'react'
import { FileCheck2 } from 'lucide-react'
import type { SettlementAuditRow } from '../types/database'

interface SettlementAuditTableProps {
  rows: SettlementAuditRow[]
}

function formatIdr(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val)
}

export function SettlementAuditTable({ rows }: SettlementAuditTableProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Matched' | 'Discrepancy'>('ALL')

  const filtered =
    statusFilter === 'ALL' ? rows : rows.filter((r) => r.audit_status === statusFilter)

  const totalCount = rows.length
  const matchedCount = rows.filter((r) => r.audit_status === 'Matched').length
  const discrepancyCount = totalCount - matchedCount
  const matchedPct = totalCount > 0 ? ((matchedCount / totalCount) * 100).toFixed(1) : '0.0'
  const discrepancyPct = totalCount > 0 ? ((discrepancyCount / totalCount) * 100).toFixed(1) : '0.0'

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-[#1E3A8A]" />
            <h3 className="font-serif text-base font-semibold text-[#0F172A]">
              PDF Financial Settlement Reconciliation Audit
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#475569] tabular-nums">
            Matched:{' '}
            <span className="font-semibold text-[#059669]">
              {matchedCount}/{totalCount} ({matchedPct}%)
            </span>
            {' · '}
            Discrepancy:{' '}
            <span className="font-semibold text-[#DC2626]">
              {discrepancyCount}/{totalCount} ({discrepancyPct}%)
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-xs">
          {(['ALL', 'Matched', 'Discrepancy'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                statusFilter === status
                  ? 'border border-[#E2E8F0] bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#475569]">
          No settlement audit records found.
        </div>
      ) : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-[#F8FAFC] text-left text-[#475569]">
              <tr className="border-b border-[#E2E8F0]">
                <th className="px-3 py-2.5 font-medium">Branch</th>
                <th className="px-3 py-2.5 font-medium">City Type</th>
                <th className="px-3 py-2.5 font-medium">Week</th>
                <th className="px-3 py-2.5 font-medium">PDF Source</th>
                <th className="px-3 py-2.5 text-right font-medium">System Net</th>
                <th className="px-3 py-2.5 text-right font-medium">PDF Payout</th>
                <th className="px-3 py-2.5 text-right font-medium">Variance</th>
                <th className="px-3 py-2.5 text-center font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((r) => (
                <tr key={r.audit_id} className="hover:bg-[#F8FAFC]">
                  <td className="px-3 py-2.5 font-semibold text-[#0F172A]">{r.restaurant_code}</td>
                  <td className="px-3 py-2.5 text-[#475569]">{r.city_type}</td>
                  <td className="px-3 py-2.5 tabular-nums text-[#0F172A]">W{r.week_number}</td>
                  <td className="px-3 py-2.5 text-[#475569]">{r.pdf_filename}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#0F172A]">
                    {formatIdr(Number(r.system_net_revenue))}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#0F172A]">
                    {formatIdr(Number(r.pdf_claimed_payout))}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-medium tabular-nums ${
                      r.audit_status === 'Discrepancy' ? 'text-[#DC2626]' : 'text-[#059669]'
                    }`}
                  >
                    {formatIdr(Number(r.variance_amount))}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium ${
                        r.audit_status === 'Matched'
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
                          : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                      }`}
                    >
                      {r.audit_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
