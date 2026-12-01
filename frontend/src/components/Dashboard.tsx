import { useEffect, useMemo, useState } from 'react'
import { Filter, RotateCcw } from 'lucide-react'
import {
  fetchBranches,
  fetchOrdersByRole,
  fetchQualityLogs,
  fetchSettlementAudit,
  type OrderFilters,
} from '../lib/queries'
import type { AuthSession } from '../types/auth'
import type {
  DimBranch,
  EtlQualityLogRow,
  OwnerOrderRow,
  SettlementAuditRow,
  SupervisorOrderRow,
} from '../types/database'
import { BottleneckChart } from './BottleneckChart'
import { ComplaintsChart } from './ComplaintsChart'
import { KpiCards } from './KpiCards'
import { QualityLogsPanel } from './QualityLogsPanel'
import { SettlementAuditTable } from './SettlementAuditTable'
import { WeatherTrafficMatrix } from './WeatherTrafficMatrix'

interface DashboardProps {
  session: AuthSession
}

export function Dashboard({ session }: DashboardProps) {
  const useFallback = session.authSource === 'local_fallback'
  const isSupervisor = session.role === 'kitchen_supervisor'

  const [activeTab, setActiveTab] = useState<'overview' | 'quality'>('overview')
  const [branches, setBranches] = useState<DimBranch[]>([])
  const [orders, setOrders] = useState<Array<SupervisorOrderRow | OwnerOrderRow>>([])
  const [settlements, setSettlements] = useState<SettlementAuditRow[]>([])
  const [qualityLogs, setQualityLogs] = useState<EtlQualityLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedBranchKey, setSelectedBranchKey] = useState<number | null>(
    isSupervisor ? session.lockedBranchKey : null,
  )
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [weather, setWeather] = useState('ALL')
  const [traffic, setTraffic] = useState('ALL')

  useEffect(() => {
    if (isSupervisor) {
      setSelectedBranchKey(session.lockedBranchKey)
    }
  }, [isSupervisor, session.lockedBranchKey])

  useEffect(() => {
    let active = true
    fetchBranches(isSupervisor ? session.lockedBranchKey : null, useFallback)
      .then((rows) => {
        if (active) setBranches(rows)
      })
      .catch(() => {
        // Non-blocking
      })
    return () => {
      active = false
    }
  }, [isSupervisor, session.lockedBranchKey, useFallback])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)

    const filters: OrderFilters = {
      branchKey: isSupervisor ? session.lockedBranchKey : selectedBranchKey,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      weather,
      traffic,
    }

    Promise.all([
      fetchOrdersByRole(session.role, filters, useFallback),
      fetchSettlementAudit(session.role, filters.branchKey, useFallback),
      fetchQualityLogs(useFallback),
    ])
      .then(([orderRows, auditRows, logRows]) => {
        if (!active) return
        setOrders(orderRows)
        setSettlements(auditRows)
        setQualityLogs(logRows)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Failed to load dashboard data')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [
    session.role,
    session.lockedBranchKey,
    isSupervisor,
    selectedBranchKey,
    dateFrom,
    dateTo,
    weather,
    traffic,
    useFallback,
  ])

  const kpis = useMemo(() => {
    const totalOrders = orders.length
    let prepSum = 0
    let lateCount = 0
    let netRevSum = 0

    for (const o of orders) {
      prepSum += Number(o.kitchen_prep_mins) || 0
      if ((Number(o.courier_delivery_mins) || 0) > 30) lateCount += 1
      if (session.role === 'owner' && 'net_revenue' in o) {
        netRevSum += Number(o.net_revenue) || 0
      }
    }

    const avgKitchenPrepMins = totalOrders > 0 ? prepSum / totalOrders : 0
    const lateDeliveryPct = totalOrders > 0 ? (lateCount / totalOrders) * 100 : 0
    const dqScorePct =
      qualityLogs.length > 0
        ? qualityLogs.reduce((acc, l) => acc + Number(l.dq_score_pct), 0) / qualityLogs.length
        : 100

    return { totalOrders, totalNetRevenue: netRevSum, avgKitchenPrepMins, lateDeliveryPct, dqScorePct }
  }, [orders, qualityLogs, session.role])

  function resetFilters() {
    if (!isSupervisor) setSelectedBranchKey(null)
    setDateFrom('')
    setDateTo('')
    setWeather('ALL')
    setTraffic('ALL')
  }

  return (
    <div className="space-y-6">
      {/* Multi-Dimensional Filter Bar & View Tabs */}
      <section className="rounded-lg border border-[#E2E8F0] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'overview'
                  ? 'border border-[#E2E8F0] bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Operational &amp; Analytics Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('quality')}
              className={`rounded px-3 py-1.5 font-medium transition-colors ${
                activeTab === 'quality'
                  ? 'border border-[#E2E8F0] bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              ETL Data Quality Logs ({qualityLogs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Filters</span>
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#475569]">
              <Filter className="h-3 w-3" />
              <span>Branch {isSupervisor ? '(Locked)' : ''}</span>
            </label>
            <select
              disabled={isSupervisor}
              value={selectedBranchKey ?? ''}
              onChange={(e) =>
                setSelectedBranchKey(e.target.value ? Number(e.target.value) : null)
              }
              className="w-full rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#1E3A8A] disabled:bg-[#F8FAFC] disabled:text-[#475569]"
            >
              {!isSupervisor && <option value="">All Branches</option>}
              {branches.map((b) => (
                <option key={b.branch_key} value={b.branch_key}>
                  {b.restaurant_code} ({b.city_type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#475569]">Date From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#475569]">Date To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#475569]">Weather</label>
            <select
              value={weather}
              onChange={(e) => setWeather(e.target.value)}
              className="w-full rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#1E3A8A]"
            >
              <option value="ALL">All Weather</option>
              {['Sunny', 'Cloudy', 'Windy', 'Fog', 'Sandstorms', 'Stormy'].map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#475569]">
              Traffic Density
            </label>
            <select
              value={traffic}
              onChange={(e) => setTraffic(e.target.value)}
              className="w-full rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#1E3A8A]"
            >
              <option value="ALL">All Traffic</option>
              {['Low', 'Medium', 'High', 'Jam'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-12 text-center text-sm text-[#475569]">
          Loading analytics data...
        </div>
      ) : activeTab === 'quality' ? (
        <QualityLogsPanel logs={qualityLogs} />
      ) : (
        <div className="space-y-6">
          <KpiCards
            role={session.role}
            totalOrders={kpis.totalOrders}
            totalNetRevenue={kpis.totalNetRevenue}
            avgKitchenPrepMins={kpis.avgKitchenPrepMins}
            lateDeliveryPct={kpis.lateDeliveryPct}
            dqScorePct={kpis.dqScorePct}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <BottleneckChart orders={orders} />
            <WeatherTrafficMatrix orders={orders} />
          </div>

          <ComplaintsChart orders={orders} />

          {session.role === 'owner' && <SettlementAuditTable rows={settlements} />}
        </div>
      )}
    </div>
  )
}
