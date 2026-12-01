import { AlertTriangle, Clock, PackageCheck, ShieldCheck, Wallet } from 'lucide-react'
import type { UserRole } from '../types/database'

interface KpiCardsProps {
  role: UserRole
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

export function KpiCards({
  role,
  totalOrders,
  totalNetRevenue,
  avgKitchenPrepMins,
  lateDeliveryPct,
  dqScorePct,
}: KpiCardsProps) {
  const isOwner = role === 'owner'

  return (
    <section
      aria-label="Primary KPIs"
      className={`grid gap-4 sm:grid-cols-2 ${isOwner ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}
    >
      <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#475569]">
          <span className="truncate">Total Valid Orders</span>
          <PackageCheck className="h-4 w-4 shrink-0 text-[#1E3A8A]" />
        </div>
        <p className="mt-2 text-base font-semibold tabular-nums tracking-tight text-[#0F172A]">
          {totalOrders.toLocaleString('en-US')}
        </p>
        <p className="mt-1 text-xs text-[#475569]">Cleaned Star Schema records</p>
      </div>

      {isOwner && (
        <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#475569]">
            <span className="truncate">Total Net Revenue</span>
            <Wallet className="h-4 w-4 shrink-0 text-[#059669]" />
          </div>
          <p className="mt-2 text-base font-semibold tabular-nums tracking-tight text-[#0F172A] break-words">
            {formatIdr(totalNetRevenue)}
          </p>
          <p className="mt-1 text-xs text-[#475569]">After platform commission</p>
        </div>
      )}

      <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#475569]">
          <span className="truncate">Avg Kitchen Prep</span>
          <Clock className="h-4 w-4 shrink-0 text-[#1E3A8A]" />
        </div>
        <p className="mt-2 text-base font-semibold tabular-nums tracking-tight text-[#0F172A]">
          {avgKitchenPrepMins.toFixed(1)}{' '}
          <span className="text-xs font-normal text-[#475569]">mins</span>
        </p>
        <p className="mt-1 text-xs text-[#475569]">Order placed to courier pickup</p>
      </div>

      <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#475569]">
          <span className="truncate">Late Delivery (&gt;30m)</span>
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${lateDeliveryPct > 25 ? 'text-[#DC2626]' : 'text-[#D97706]'}`}
          />
        </div>
        <p
          className={`mt-2 text-base font-semibold tabular-nums tracking-tight ${
            lateDeliveryPct > 25 ? 'text-[#DC2626]' : 'text-[#0F172A]'
          }`}
        >
          {lateDeliveryPct.toFixed(1)}%
        </p>
        <p className="mt-1 text-xs text-[#475569]">SLA breach threshold &gt; 30 mins</p>
      </div>

      <div className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#475569]">
          <span className="truncate">Data Quality Score</span>
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#059669]" />
        </div>
        <p className="mt-2 text-base font-semibold tabular-nums tracking-tight text-[#059669]">
          {dqScorePct.toFixed(2)}%
        </p>
        <p className="mt-1 text-xs text-[#475569]">5-dimension ETL validation</p>
      </div>
    </section>
  )
}
