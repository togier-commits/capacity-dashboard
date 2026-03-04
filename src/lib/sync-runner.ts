/**
 * Daily Sync Runner
 * Orchestrates syncing data from TANDA and Salesforce to D1
 */

import type { Env } from '../types'
import { createTandaClient } from '../tanda/client'
import { createSalesforceClient } from '../salesforce/client'
import type { TandaDepartment, TandaUser, TandaSchedule, TandaLeave } from '../tanda/types'

const D1_BATCH_SIZE = 50

interface SyncLogEntry {
  id?: number
  sync_type: string
  started_at: string
  completed_at?: string
  records_processed: number
  status: string
  error_message?: string
}

async function logSyncStart(db: D1Database, syncType: string): Promise<number> {
  const result = await db.prepare(`
    INSERT INTO sync_log (sync_type, started_at, status)
    VALUES (?, datetime('now'), 'running')
  `).bind(syncType).run()
  return result.meta.last_row_id as number
}

async function logSyncComplete(
  db: D1Database,
  logId: number,
  recordsProcessed: number,
  status: string,
  errorMessage?: string
): Promise<void> {
  await db.prepare(`
    UPDATE sync_log
    SET completed_at = datetime('now'),
        records_processed = ?,
        status = ?,
        error_message = ?
    WHERE id = ?
  `).bind(recordsProcessed, status, errorMessage || null, logId).run()
}

/**
 * Sync TANDA departments to D1
 */
async function syncDepartments(env: Env): Promise<{ synced: number; errors: string[] }> {
  const client = createTandaClient(env)
  if (!client) {
    return { synced: 0, errors: ['TANDA not configured'] }
  }

  const logId = await logSyncStart(env.DB, 'tanda_departments')
  const errors: string[] = []
  let synced = 0

  try {
    const departments = await client.getDepartments()
    
    const statements = departments.map(dept =>
      env.DB.prepare(`
        INSERT INTO departments (tanda_id, name, region, synced_at)
        VALUES (?, ?, ?, datetime('now'))
        ON CONFLICT(tanda_id) DO UPDATE SET
          name = excluded.name,
          region = excluded.region,
          synced_at = datetime('now')
      `).bind(dept.id, dept.name, inferRegionFromDepartment(dept))
    )

    for (let i = 0; i < statements.length; i += D1_BATCH_SIZE) {
      const batch = statements.slice(i, i + D1_BATCH_SIZE)
      await env.DB.batch(batch)
      synced += batch.length
    }

    await logSyncComplete(env.DB, logId, synced, 'success')
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error'
    errors.push(msg)
    await logSyncComplete(env.DB, logId, synced, 'error', msg)
  }

  return { synced, errors }
}

/**
 * Sync TANDA users (staff) to D1
 */
async function syncStaff(env: Env): Promise<{ synced: number; errors: string[] }> {
  const client = createTandaClient(env)
  if (!client) {
    return { synced: 0, errors: ['TANDA not configured'] }
  }

  const logId = await logSyncStart(env.DB, 'tanda_users')
  const errors: string[] = []
  let synced = 0

  try {
    const users = await client.getUsers()
    
    const statements = users.map(user =>
      env.DB.prepare(`
        INSERT INTO staff (tanda_user_id, name, email, manager_tanda_id, department_ids, is_active, synced_at)
        VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(tanda_user_id) DO UPDATE SET
          name = excluded.name,
          email = excluded.email,
          manager_tanda_id = excluded.manager_tanda_id,
          department_ids = excluded.department_ids,
          is_active = excluded.is_active,
          synced_at = datetime('now')
      `).bind(
        user.id,
        user.name,
        user.email || null,
        null, // TANDA doesn't expose manager directly - would need custom field
        user.department_ids ? JSON.stringify(user.department_ids) : null,
        user.active ? 1 : 0
      )
    )

    for (let i = 0; i < statements.length; i += D1_BATCH_SIZE) {
      const batch = statements.slice(i, i + D1_BATCH_SIZE)
      await env.DB.batch(batch)
      synced += batch.length
    }

    await logSyncComplete(env.DB, logId, synced, 'success')
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error'
    errors.push(msg)
    await logSyncComplete(env.DB, logId, synced, 'error', msg)
  }

  return { synced, errors }
}

/**
 * Sync daily capacity metrics
 */
async function syncDailyCapacity(env: Env, date: string): Promise<{ synced: number; errors: string[] }> {
  const tandaClient = createTandaClient(env)
  const sfClient = createSalesforceClient(env)
  
  const errors: string[] = []
  let synced = 0

  const logId = await logSyncStart(env.DB, 'daily_capacity')

  try {
    // Get all departments
    const deptResult = await env.DB.prepare('SELECT tanda_id, name FROM departments').all()
    const departments = deptResult.results as Array<{ tanda_id: number; name: string }>

    // Get all active staff with their departments
    const staffResult = await env.DB.prepare(`
      SELECT tanda_user_id, department_ids FROM staff WHERE is_active = 1
    `).all()
    const staff = staffResult.results as Array<{ tanda_user_id: number; department_ids: string | null }>

    // Build department -> staff count map
    const deptStaffCount = new Map<number, number>()
    for (const s of staff) {
      if (s.department_ids) {
        const deptIds = JSON.parse(s.department_ids) as number[]
        for (const deptId of deptIds) {
          deptStaffCount.set(deptId, (deptStaffCount.get(deptId) || 0) + 1)
        }
      }
    }

    // Get schedules for the date (who's working)
    let scheduledByDept = new Map<number, number>()
    if (tandaClient) {
      try {
        const schedules = await tandaClient.getSchedules(date, date)
        for (const sched of schedules) {
          if (sched.department_id) {
            scheduledByDept.set(sched.department_id, (scheduledByDept.get(sched.department_id) || 0) + 1)
          }
        }
      } catch (e) {
        errors.push(`Failed to fetch schedules: ${e instanceof Error ? e.message : 'Unknown'}`)
      }
    }

    // Get leave for the date
    let onLeaveByDept = new Map<number, number>()
    if (tandaClient) {
      try {
        const leave = await tandaClient.getLeave(date, date)
        const approvedLeave = leave.filter(l => l.status === 'approved')
        
        // Map leave to departments via staff
        const staffDeptMap = new Map<number, number[]>()
        for (const s of staff) {
          if (s.department_ids) {
            staffDeptMap.set(s.tanda_user_id, JSON.parse(s.department_ids))
          }
        }
        
        for (const l of approvedLeave) {
          const depts = staffDeptMap.get(l.user_id) || []
          for (const deptId of depts) {
            onLeaveByDept.set(deptId, (onLeaveByDept.get(deptId) || 0) + 1)
          }
        }
      } catch (e) {
        errors.push(`Failed to fetch leave: ${e instanceof Error ? e.message : 'Unknown'}`)
      }
    }

    // Get case counts from Salesforce
    let casesBySkillGroup = { created: new Map<string, number>(), resolved: new Map<string, number>() }
    if (sfClient) {
      try {
        casesBySkillGroup = await sfClient.getCaseCountsBySkillGroup(date, date)
      } catch (e) {
        errors.push(`Failed to fetch Salesforce cases: ${e instanceof Error ? e.message : 'Unknown'}`)
      }
    }

    // Build capacity_daily records
    const statements = departments.map(dept => {
      const totalStaff = deptStaffCount.get(dept.tanda_id) || 0
      const scheduledStaff = scheduledByDept.get(dept.tanda_id) || 0
      const onLeave = onLeaveByDept.get(dept.tanda_id) || 0
      const casesCreated = casesBySkillGroup.created.get(dept.name) || 0
      const casesResolved = casesBySkillGroup.resolved.get(dept.name) || 0
      const utilizationRate = totalStaff > 0 ? scheduledStaff / totalStaff : null
      const netFlow = casesCreated - casesResolved

      return env.DB.prepare(`
        INSERT INTO capacity_daily (date, department_id, total_staff, scheduled_staff, on_leave, cases_created, cases_resolved, utilization_rate, net_flow, synced_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(date, department_id) DO UPDATE SET
          total_staff = excluded.total_staff,
          scheduled_staff = excluded.scheduled_staff,
          on_leave = excluded.on_leave,
          cases_created = excluded.cases_created,
          cases_resolved = excluded.cases_resolved,
          utilization_rate = excluded.utilization_rate,
          net_flow = excluded.net_flow,
          synced_at = datetime('now')
      `).bind(date, dept.tanda_id, totalStaff, scheduledStaff, onLeave, casesCreated, casesResolved, utilizationRate, netFlow)
    })

    for (let i = 0; i < statements.length; i += D1_BATCH_SIZE) {
      const batch = statements.slice(i, i + D1_BATCH_SIZE)
      await env.DB.batch(batch)
      synced += batch.length
    }

    await logSyncComplete(env.DB, logId, synced, errors.length > 0 ? 'partial' : 'success', errors.join('; '))
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Unknown error'
    errors.push(msg)
    await logSyncComplete(env.DB, logId, synced, 'error', msg)
  }

  return { synced, errors }
}

/**
 * Infer region from department name or other metadata
 */
function inferRegionFromDepartment(dept: TandaDepartment): string | null {
  const name = dept.name.toUpperCase()
  if (name.includes('NAMER') || name.includes('AMER') || name.includes('US')) return 'NAMER'
  if (name.includes('EMEA') || name.includes('EU') || name.includes('EUROPE')) return 'EMEA'
  if (name.includes('APAC') || name.includes('ASIA') || name.includes('PACIFIC')) return 'APAC'
  return null
}

/**
 * Run the full daily sync
 */
export async function runDailySync(env: Env): Promise<{
  departments: { synced: number; errors: string[] }
  staff: { synced: number; errors: string[] }
  capacity: { synced: number; errors: string[] }
}> {
  console.log('[SYNC] Starting daily sync...')
  
  // Get yesterday's date (sync for completed day)
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const dateStr = yesterday.toISOString().split('T')[0]

  // Sync in order: departments -> staff -> capacity
  const deptResult = await syncDepartments(env)
  console.log(`[SYNC] Departments: ${deptResult.synced} synced, ${deptResult.errors.length} errors`)

  const staffResult = await syncStaff(env)
  console.log(`[SYNC] Staff: ${staffResult.synced} synced, ${staffResult.errors.length} errors`)

  const capacityResult = await syncDailyCapacity(env, dateStr)
  console.log(`[SYNC] Capacity for ${dateStr}: ${capacityResult.synced} synced, ${capacityResult.errors.length} errors`)

  return {
    departments: deptResult,
    staff: staffResult,
    capacity: capacityResult
  }
}

/**
 * Backfill historical data
 */
export async function backfillHistory(env: Env, daysBack: number): Promise<{
  daysProcessed: number
  errors: string[]
}> {
  const errors: string[] = []
  let daysProcessed = 0

  // First sync departments and staff
  await syncDepartments(env)
  await syncStaff(env)

  // Then backfill each day
  for (let i = 1; i <= daysBack; i++) {
    const date = new Date()
    date.setDate(date.getDate() - i)
    const dateStr = date.toISOString().split('T')[0]

    try {
      const result = await syncDailyCapacity(env, dateStr)
      if (result.errors.length > 0) {
        errors.push(`${dateStr}: ${result.errors.join(', ')}`)
      }
      daysProcessed++
      
      // Rate limit to avoid overwhelming APIs
      await new Promise(resolve => setTimeout(resolve, 500))
    } catch (e) {
      errors.push(`${dateStr}: ${e instanceof Error ? e.message : 'Unknown error'}`)
    }
  }

  return { daysProcessed, errors }
}
