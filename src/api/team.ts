/**
 * Team Capacity API Handler
 * GET /api/capacity/by-team
 */

import { Context } from 'hono'
import type { Env, TeamCapacityResponse } from '../types'

export async function getTeamCapacity(c: Context<{ Bindings: Env }>): Promise<Response> {
  const db = c.env.DB
  const query = c.req.query()

  // Default to last 30 days
  const now = new Date()
  const endDate = query.end || now.toISOString().split('T')[0]
  const startDateObj = new Date(query.start || now)
  if (!query.start) {
    startDateObj.setDate(startDateObj.getDate() - 30)
  }
  const startDate = query.start || startDateObj.toISOString().split('T')[0]
  
  const managerId = query.managerId ? parseInt(query.managerId, 10) : null

  try {
    let sql = `
      SELECT 
        manager_tanda_id,
        manager_name,
        SUM(total_staff) / COUNT(DISTINCT date) as avg_total_staff,
        SUM(scheduled_staff) / COUNT(DISTINCT date) as avg_scheduled_staff,
        SUM(cases_created) as total_cases_created,
        SUM(cases_resolved) as total_cases_resolved
      FROM capacity_by_team
      WHERE date >= ? AND date <= ?
    `
    const params: (string | number)[] = [startDate, endDate]

    if (managerId) {
      sql += ' AND manager_tanda_id = ?'
      params.push(managerId)
    }

    sql += ' GROUP BY manager_tanda_id, manager_name ORDER BY avg_total_staff DESC'

    const result = await db.prepare(sql).bind(...params).all()

    const teams = (result.results as any[]).map(row => {
      const totalStaff = Math.round(row.avg_total_staff || 0)
      const scheduledStaff = Math.round(row.avg_scheduled_staff || 0)
      return {
        managerId: row.manager_tanda_id,
        managerName: row.manager_name || 'Unknown',
        totalStaff,
        scheduledStaff,
        utilizationRate: totalStaff > 0 ? scheduledStaff / totalStaff : 0,
        casesCreated: row.total_cases_created || 0,
        casesResolved: row.total_cases_resolved || 0
      }
    })

    const response: TeamCapacityResponse = {
      period: {
        start: startDate,
        end: endDate
      },
      teams
    }

    return c.json(response)
  } catch (err) {
    console.error('[Team Capacity] Error:', err)
    return c.json({
      error: 'Failed to fetch team capacity',
      message: err instanceof Error ? err.message : 'Unknown error'
    }, 500)
  }
}
