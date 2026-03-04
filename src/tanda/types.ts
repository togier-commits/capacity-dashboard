/**
 * TANDA API Type Definitions
 * Based on https://my.tanda.co/api/v2/documentation
 */

export interface TandaUser {
  id: number
  name: string
  email?: string
  employee_id?: string
  phone?: string
  photo?: string
  department_ids?: number[]
  award_ids?: number[]
  active: boolean
  created_at?: string
  updated_at?: string
}

export interface TandaShift {
  id: number
  user_id: number
  date: string
  start: number
  finish: number
  break_start?: number
  break_finish?: number
  break_length?: number
  department_id?: number
  shift_detail_id?: number
  status?: string
  cost?: number
  tag?: string
  tag_id?: number
  notes?: string
  created_at?: string
  updated_at?: string
}

export interface TandaLeave {
  id: number
  user_id: number
  leave_type: string
  start: string
  finish: string
  status: 'pending' | 'approved' | 'rejected'
  hours?: number
  hours_per_day?: number
  reason?: string
  approver_id?: number
  approved_at?: string
  created_at?: string
  updated_at?: string
}

export interface TandaDepartment {
  id: number
  name: string
  colour?: string
  staff?: number[]
  location_id?: number
  export_name?: string
  qualification_ids?: number[]
  created_at?: string
  updated_at?: string
}

export interface TandaSchedule {
  id: number
  roster_id: number
  user_id: number
  start: number
  finish: number
  breaks?: Array<{ start: number; finish: number; length?: number }>
  department_id?: number
  shift_detail_id?: number
  automatic_break_length?: number
  last_published_at?: string
  record_id?: number
  needs_acceptance?: boolean
  creation_method?: string
  creation_platform?: string
  accepted?: boolean
  updated_at?: string
  created_at?: string
}

export interface TandaRosterFull {
  id: number
  start: string
  finish: string
  schedules: TandaSchedule[]
  cost?: number
  show_costs?: boolean
}

export interface SyncResult {
  fetched: number
  synced: number
  errors: number
  errorDetails?: string[]
}
