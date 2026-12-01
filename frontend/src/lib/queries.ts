import { supabase } from './supabase'
import type {
  DimBranch,
  EtlQualityLogRow,
  OwnerOrderRow,
  SettlementAuditRow,
  SupervisorOrderRow,
  UserRole,
} from '../types/database'

export interface OrderFilters {
  branchKey?: number | null
  dateFrom?: string
  dateTo?: string
  weather?: string
  traffic?: string
}

function requireClient() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.',
    )
  }
  return supabase
}

export async function checkDatabaseConnection(): Promise<{ ok: boolean; message: string }> {
  if (!supabase) {
    return {
      ok: false,
      message: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment.',
    }
  }
  const { error } = await supabase.from('dim_branch').select('branch_key').limit(1)
  if (error) {
    return { ok: false, message: error.message }
  }
  return { ok: true, message: 'Connected to Supabase PostgreSQL' }
}

export async function fetchBranchByCode(restaurantCode: string): Promise<DimBranch | null> {
  const client = requireClient()
  const { data, error } = await client
    .from('dim_branch')
    .select('branch_key, restaurant_code, city_type, latitude, longitude')
    .eq('restaurant_code', restaurantCode.trim().toUpperCase())
    .maybeSingle()

  if (error) throw error
  return (data as DimBranch | null) ?? null
}

export async function fetchBranches(lockedBranchKey?: number | null): Promise<DimBranch[]> {
  const client = requireClient()
  let query = client
    .from('dim_branch')
    .select('branch_key, restaurant_code, city_type, latitude, longitude')
    .order('restaurant_code', { ascending: true })

  if (lockedBranchKey) {
    query = query.eq('branch_key', lockedBranchKey)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as DimBranch[]
}

export async function fetchOrdersByRole(
  role: UserRole,
  filters: OrderFilters = {},
  limit = 5000,
): Promise<SupervisorOrderRow[] | OwnerOrderRow[]> {
  const client = requireClient()
  // Governance enforcement: kitchen_supervisor strictly queries non-financial view
  const viewName = role === 'owner' ? 'vw_owner_orders' : 'vw_kitchen_supervisor_orders'

  let query = client.from(viewName).select('*').limit(limit)

  if (filters.branchKey) {
    query = query.eq('branch_key', filters.branchKey)
  }
  if (filters.dateFrom) {
    query = query.gte('order_date', filters.dateFrom)
  }
  if (filters.dateTo) {
    query = query.lte('order_date', filters.dateTo)
  }
  if (filters.weather && filters.weather !== 'ALL') {
    query = query.eq('weather_condition', filters.weather)
  }
  if (filters.traffic && filters.traffic !== 'ALL') {
    query = query.eq('traffic_density', filters.traffic)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as SupervisorOrderRow[] | OwnerOrderRow[]
}

export async function fetchSettlementAudit(
  role: UserRole,
  branchKey?: number | null,
): Promise<SettlementAuditRow[]> {
  if (role !== 'owner') {
    return []
  }
  const client = requireClient()
  let query = client
    .from('vw_owner_settlement_audit')
    .select('*')
    .order('week_number', { ascending: true })
    .order('restaurant_code', { ascending: true })

  if (branchKey) {
    query = query.eq('branch_key', branchKey)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as SettlementAuditRow[]
}

export async function fetchQualityLogs(): Promise<EtlQualityLogRow[]> {
  const client = requireClient()
  const { data, error } = await client
    .from('etl_quality_logs')
    .select('*')
    .order('run_id', { ascending: false })
    .limit(50)

  if (error) throw error
  return (data ?? []) as EtlQualityLogRow[]
}
