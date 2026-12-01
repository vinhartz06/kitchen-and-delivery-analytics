import { Clock, AlertTriangle, PackageCheck, ShieldCheck, Wallet } from 'lucide-react'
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
      className={`grid gap-4 sm:grid-cols-2 ${isOwner ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}
    >
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
          <span>Total Valid Orders</span>
          <PackageCheck className="h-4 w-4 text-[#1E3A8A]" />
        </div>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0F172A]">
          {totalOrders.toLocaleString('en-US')}
        </p>
        <p className="mt-1 text-xs text-[#475569]">Cleaned Star Schema records</p>
      </div>

      {isOwner && (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
            <span>Total Net Revenue</span>
            <Wallet className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0F172A]">
            {formatIdr(totalNetRevenue)}
          </p>
          <p className="mt-1 text-xs text-[#475569]">After platform commission</p>
        </div>
      )}

      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
          <span>Avg Kitchen Prep</span>
          <Clock className="h-4 w-4 text-[#1E3A8A]" />
        </div>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-[#0F172A]">
          {avgKitchenPrepMins.toFixed(1)} <span className="text-sm font-normal text-[#475569]">mins</span>
        </p>
        <p className="mt-1 text-xs text-[#475569]">Order placed to courier pickup</p>
      </div>

      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
          <span>Late Delivery (&gt;30m)</span>
          <AlertTriangle
            className={`h-4 w-4 ${lateDeliveryPct > 25 ? 'text-[#DC2626]' : 'text-[#D97706]'}`}
          />
        </div>
        <p
          className={`mt-2 text-2xl font-semibold tabular-nums ${
            lateDeliveryPct > 25 ? 'text-[#DC2626]' : 'text-[#0F172A]'
          }`}
        >
          {lateDeliveryPct.toFixed(1)}%
        </p>
        <p className="mt-1 text-xs text-[#475569]">SLA breach threshold &gt; 30 mins</p>
      </div>

      <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
          <span>Data Quality Score</span>
          <ShieldCheck className="h-4 w-4 text-[#059669]" />
        </div>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-[#059669]">
          {dqScorePct.toFixed(2)}%
        </p>
        <p className="mt-1 text-xs text-[#475569]">5-dimension ETL validation</p>
      </div>
    </section>
  )
}
