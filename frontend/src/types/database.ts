export type UserRole = 'owner' | 'kitchen_supervisor'

export interface DimBranch {
  branch_key: number
  restaurant_code: string
  city_type: string
  latitude: number | null
  longitude: number | null
}

export interface SupervisorOrderRow {
  order_id: string
  date_key: number
  order_date: string
  day_of_week: string
  week_number: number
  order_hour: number
  shift_period: string
  is_festival: boolean
  branch_key: number
  restaurant_code: string
  city_type: string
  env_key: number
  weather_condition: string
  traffic_density: string
  vehicle_type: string
  kitchen_prep_mins: number
  courier_delivery_mins: number
  distance_km: number
  multiple_deliveries: number
  complaint_category: string
  delivery_rating: number | null
  kitchen_station: string
  packaging_type: string
}

export interface OwnerOrderRow extends SupervisorOrderRow {
  latitude: number | null
  longitude: number | null
  gross_amount: number
  commission_amount: number
  net_revenue: number
}

export interface SettlementAuditRow {
  audit_id: number
  branch_key: number
  restaurant_code: string
  city_type: string
  week_number: number
  pdf_filename: string
  system_net_revenue: number
  pdf_claimed_payout: number
  variance_amount: number
  audit_status: 'Matched' | 'Discrepancy'
}

export interface EtlQualityLogRow {
  run_id: number
  execution_timestamp: string
  source_name: string
  raw_row_count: number
  valid_row_count: number
  duplicate_removed: number
  null_imputed: number
  dq_score_pct: number
}
