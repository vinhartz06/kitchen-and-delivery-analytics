import { DatabaseZap } from 'lucide-react'
import type { EtlQualityLogRow } from '../types/database'

interface QualityLogsPanelProps {
  logs: EtlQualityLogRow[]
}

export function QualityLogsPanel({ logs }: QualityLogsPanelProps) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-6">
      <div className="mb-4 flex items-center gap-2">
        <DatabaseZap className="h-4 w-4 text-[#1E3A8A]" />
        <div>
          <h3 className="font-serif text-base font-semibold text-[#0F172A]">
            ETL Data Quality Audit Logs (etl_quality_logs)
          </h3>
          <p className="text-xs text-[#475569]">
            Quantitative measurement across Uniqueness, Completeness, Validity, Consistency, and Timeliness &amp; Accuracy.
          </p>
        </div>
      </div>

      {logs.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#475569]">
          No ETL quality logs recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-[#F8FAFC] text-left text-[#475569]">
              <tr className="border-b border-[#E2E8F0]">
                <th className="px-3 py-2.5 font-medium">Run ID</th>
                <th className="px-3 py-2.5 font-medium">Timestamp</th>
                <th className="px-3 py-2.5 font-medium">Source Name</th>
                <th className="px-3 py-2.5 text-right font-medium">Raw Rows</th>
                <th className="px-3 py-2.5 text-right font-medium">Valid Rows</th>
                <th className="px-3 py-2.5 text-right font-medium">Duplicates Removed</th>
                <th className="px-3 py-2.5 text-right font-medium">Nulls Imputed</th>
                <th className="px-3 py-2.5 text-right font-medium">DQ Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {logs.map((log) => (
                <tr key={log.run_id} className="hover:bg-[#F8FAFC]">
                  <td className="px-3 py-2.5 tabular-nums text-[#475569]">#{log.run_id}</td>
                  <td className="px-3 py-2.5 tabular-nums text-[#475569]">
                    {new Date(log.execution_timestamp).toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-[#0F172A]">{log.source_name}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#0F172A]">
                    {log.raw_row_count.toLocaleString('en-US')}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#0F172A]">
                    {log.valid_row_count.toLocaleString('en-US')}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#475569]">
                    {log.duplicate_removed.toLocaleString('en-US')}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#475569]">
                    {log.null_imputed.toLocaleString('en-US')}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#059669]">
                    {Number(log.dq_score_pct).toFixed(2)}%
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
