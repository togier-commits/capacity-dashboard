import type { D1Database } from '@cloudflare/workers-types'

export interface Env {
  DB: D1Database
  
  // TANDA
  TANDA_ACCESS_TOKEN: string
  TANDA_API_URL?: string
  
  // Salesforce
  SF_USERNAME: string
  SF_PASSWORD: string
  SF_SECURITY_TOKEN: string
  SF_CLIENT_ID: string
  SF_CLIENT_SECRET: string
  SF_LOGIN_URL?: string
  
  // General
  ENVIRONMENT?: string
}

// Database models
export interface Department {
  id: number
  tanda_id: number
  name: string
  region: string | null
  synced_at: string | null
}

export interface Staff {
  id: number
  tanda_user_id: number
  name: string
  email: string | null
  manager_tanda_id: number | null
  department_ids: string | null  // JSON array
  is_active: number
  synced_at: string | null
}

export interface CapacityDaily {
  id: number
  date: string
  department_id: number
  total_staff: number
  scheduled_staff: number
  on_leave: number
  cases_created: number
  cases_resolved: number
  utilization_rate: number | null
  net_flow: number | null
  synced_at: string | null
}

export interface CapacityByTeam {
  id: number
  date: string
  manager_tanda_id: number
  manager_name: string | null
  total_staff: number
  scheduled_staff: number
  cases_created: number
  cases_resolved: number
  synced_at: string | null
}

// API response types
export interface CapacityDataPoint {
  date: string
  totalStaff: number
  scheduledStaff: number
  utilizationRate: number
  onLeave: number
  casesCreated: number
  casesResolved: number
  netFlow: number
}

export interface CapacityOverviewResponse {
  period: {
    start: string
    end: string
    granularity: 'daily' | 'weekly' | 'monthly' | 'quarterly'
  }
  filters: {
    departments: string[]
    regions: string[]
  }
  series: CapacityDataPoint[]
  totals: {
    avgTotalStaff: number
    avgScheduledStaff: number
    avgUtilizationRate: number
    totalCasesCreated: number
    totalCasesResolved: number
    totalNetFlow: number
  }
}

export interface YoYComparisonResponse {
  period: {
    start: string
    end: string
    granularity: 'daily' | 'weekly' | 'monthly' | 'quarterly'
  }
  current: CapacityDataPoint[]
  previous: CapacityDataPoint[]
  change: {
    avgStaffChange: number
    avgUtilizationChange: number
    casesCreatedChange: number
    casesResolvedChange: number
  }
}

export interface TeamCapacityResponse {
  period: {
    start: string
    end: string
  }
  teams: Array<{
    managerId: number
    managerName: string
    totalStaff: number
    scheduledStaff: number
    utilizationRate: number
    casesCreated: number
    casesResolved: number
  }>
}

export interface DepartmentListResponse {
  departments: Array<{
    id: number
    name: string
    region: string | null
  }>
}
