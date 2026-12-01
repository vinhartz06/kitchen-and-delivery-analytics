import { useEffect, useMemo, useState, type ComponentType } from 'react'
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CloudSun,
  DatabaseZap,
  FileCheck2,
  Filter,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  RotateCcw,
  ShieldCheck,
  UtensilsCrossed,
  X,
} from 'lucide-react'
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
import { KpiBreakdownPanel } from './KpiBreakdownPanel'
import { KpiCards } from './KpiCards'
import { QualityLogsPanel } from './QualityLogsPanel'
import { SettlementAuditTable } from './SettlementAuditTable'
import { WeatherTrafficMatrix } from './WeatherTrafficMatrix'

export type DashboardSection =
  | 'overview'
  | 'kpis'
  | 'bottleneck'
  | 'weather'
  | 'complaints'
  | 'settlement'
  | 'quality'

interface DashboardProps {
  session: AuthSession
  isLocalMode: boolean
  localStatus: { ok: boolean; message: string } | null
  onLogout: () => void
}

interface NavItem {
  id: DashboardSection
  label: string
  icon: ComponentType<{ className?: string }>
  badge?: number
  ownerOnly?: boolean
}

export function Dashboard({ session, isLocalMode, localStatus, onLogout }: DashboardProps) {
  const useFallback = session.authSource === 'local_fallback'
  const isSupervisor = session.role === 'kitchen_supervisor'

  const [activeSection, setActiveSection] = useState<DashboardSection>('overview')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [branches, setBranches] = useState<DimBranch[]>([])
  const [orders, setOrders] = useState<Array<SupervisorOrderRow | OwnerOrderRow>>([])
  const [settlements, setSettlements] = useState<SettlementAuditRow[]>([])
  const [qualityLogs, setQualityLogs] = useState<EtlQualityLogRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadAllOrders, setLoadAllOrders] = useState(false)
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
      if (activeSection === 'settlement') setActiveSection('overview')
    }
  }, [isSupervisor, session.lockedBranchKey, activeSection])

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

    const maxRows = !isSupervisor && loadAllOrders ? 100000 : 10000

    Promise.all([
      fetchOrdersByRole(session.role, filters, useFallback, maxRows),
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
    loadAllOrders,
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

  function handleSelectSection(id: DashboardSection) {
    setActiveSection(id)
    setMobileMenuOpen(false)
  }

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Operational & Analytics Overview', icon: LayoutDashboard },
    { id: 'kpis', label: 'Primary KPIs & Breakdown', icon: Gauge },
    { id: 'bottleneck', label: 'Kitchen vs. Courier Bottleneck', icon: BarChart3 },
    { id: 'weather', label: 'Weather & Traffic Impact', icon: CloudSun },
    { id: 'complaints', label: 'Customer Complaints', icon: MessageSquareWarning },
    { id: 'settlement', label: 'PDF Settlement Audit', icon: FileCheck2, ownerOnly: true },
    { id: 'quality', label: 'ETL Data Quality Logs', icon: DatabaseZap, badge: qualityLogs.length },
  ]

  const visibleNavItems = navItems.filter((item) => !item.ownerOnly || session.role === 'owner')

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] lg:flex">
      {/* Mobile Top Bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E2E8F0] bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E3A8A]">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          <div>
            <div className="font-serif text-sm font-semibold text-[#0F172A]">
              Kitchen &amp; Delivery Analytics
            </div>
            <div className="text-[11px] text-[#475569]">{session.displayName}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="rounded-md border border-[#E2E8F0] bg-white p-2 text-[#0F172A]"
          aria-label="Toggle navigation menu"
        >
          {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0F172A]/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed / Sticky Left Admin Sidebar (Overlay Drawer on Mobile) */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 flex shadow-lg' : 'hidden'
        } w-64 shrink-0 flex-col border-r border-[#E2E8F0] bg-white lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen lg:shadow-none`}
      >
        {/* Brand Logo & Title */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E3A8A]">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-sm font-semibold leading-tight text-[#0F172A]">
                Kitchen &amp; Delivery Analytics
              </h1>
              <p className="mt-0.5 truncate text-[11px] text-[#475569]">
                Enterprise Data System
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-md border border-[#E2E8F0] p-1 text-[#475569] hover:text-[#0F172A] lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Dashboard Navigation" className="flex flex-1 min-h-0 flex-col justify-center overflow-y-auto p-3">
          <div className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
            Analytics Views
          </div>
          <ul className="flex flex-col gap-[clamp(2px,0.8vh,10px)]">
            {visibleNavItems.map((item) => {
              const Icon = item.icon
              const active = activeSection === item.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-[clamp(6px,0.85vh,10px)] text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#1E3A8A]'
                        : 'border border-transparent text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${active ? 'text-[#1E3A8A]' : 'text-[#64748B]'}`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && (
                      <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[11px] tabular-nums text-[#475569]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Bottom Account, Local Status & Sign Out */}
        <div className="space-y-2 border-t border-[#E2E8F0] p-3">
          {isLocalMode && localStatus && (
            <div
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] ${
                localStatus.ok
                  ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
                  : 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]'
              }`}
            >
              {localStatus.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">{localStatus.message}</span>
            </div>
          )}

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-[#0F172A]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A]" />
              <span className="truncate">{session.displayName}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
              <span>{session.role}</span>
              {session.lockedBranchCode && (
                <span className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-medium text-[#1E3A8A]">
                  {session.lockedBranchCode}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#FEE2E2]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Scrollable Workspace */}
      <main className="min-w-0 flex-1 space-y-6 p-4 sm:p-6">
        {activeSection !== 'quality' && (
          <section className="rounded-lg border border-[#E2E8F0] bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                <Filter className="h-3.5 w-3.5 text-[#1E3A8A]" />
                <span>Multi-Dimensional Filters</span>
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Filters</span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#475569]">
                  Branch {isSupervisor ? '(Locked)' : ''}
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
        )}

        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        {!loading &&
          !error &&
          session.role === 'owner' &&
          activeSection !== 'quality' &&
          activeSection !== 'settlement' &&
          (orders.length >= 10000 || loadAllOrders) && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
                loadAllOrders
                  ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
                  : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]'
              }`}
            >
              <span className="font-medium">
                {loadAllOrders ? (
                  <>
                    Showing all{' '}
                    <span className="font-bold tabular-nums">
                      {orders.length.toLocaleString('en-US')}
                    </span>{' '}
                    valid orders.
                  </>
                ) : (
                  <>
                    Showing the latest{' '}
                    <span className="font-bold tabular-nums">10,000</span> orders for fast
                    loading.
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => setLoadAllOrders((prev) => !prev)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-colors ${
                  loadAllOrders
                    ? 'bg-[#059669] hover:bg-[#047857]'
                    : 'bg-[#1E3A8A] hover:bg-[#1E40AF]'
                }`}
              >
                {loadAllOrders ? 'Switch to Latest 10,000' : 'Load All Orders'}
              </button>
            </div>
          )}

        {loading ? (
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-12 text-center text-sm text-[#475569]">
            Loading analytics data...
          </div>
        ) : activeSection === 'quality' ? (
          <QualityLogsPanel logs={qualityLogs} />
        ) : activeSection === 'kpis' ? (
          <KpiBreakdownPanel
            role={session.role}
            orders={orders}
            qualityLogs={qualityLogs}
            totalOrders={kpis.totalOrders}
            totalNetRevenue={kpis.totalNetRevenue}
            avgKitchenPrepMins={kpis.avgKitchenPrepMins}
            lateDeliveryPct={kpis.lateDeliveryPct}
            dqScorePct={kpis.dqScorePct}
          />
        ) : activeSection === 'bottleneck' ? (
          <BottleneckChart orders={orders} />
        ) : activeSection === 'weather' ? (
          <WeatherTrafficMatrix orders={orders} />
        ) : activeSection === 'complaints' ? (
          <ComplaintsChart orders={orders} showSamples />
        ) : activeSection === 'settlement' && session.role === 'owner' ? (
          <SettlementAuditTable rows={settlements} />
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

            <div className="grid gap-6 xl:grid-cols-2">
              <BottleneckChart orders={orders} />
              <WeatherTrafficMatrix orders={orders} />
            </div>

            <ComplaintsChart orders={orders} />

            {session.role === 'owner' && <SettlementAuditTable rows={settlements} />}
          </div>
        )}
      </main>
    </div>
  )
}
