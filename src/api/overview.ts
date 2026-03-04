/**
 * Capacity Overview API Handler
 * GET /api/capacity/overview
 */

import { Context } from 'hono'
import type { Env, CapacityOverviewResponse, CapacityDataPoint } from '../types'

type Granularity = 'daily' | 'weekly' | 'monthly' | 'quarterly'

interface QueryParams {
  start?: string
  end?: string
  granularity?: string
  department?: string
  region?: string
}

function getDateRange(start?: string, end?: string): { startDate: string; endDate: string } {
  const now = new Date()
  const endDate = end || now.toISOString().split('T')[0]
  
  if (start) {
    return { startDate: start, endDate }
  }
  
  // Default to last 30 days
  const startDateObj = new Date(now)
  startDateObj.setDate(startDateObj.getDate() - 30)
  return { startDate: startDateObj.toISOString().split('T')[0], endDate }
}

function parseGranularity(g?: string): Granularity {
  if (g === 'weekly' || g === 'monthly' || g === 'quarterly') return g
  return 'daily'
}

function aggregateByGranularity(
  data: CapacityDataPoint[],
  granularity: Granularity
): CapacityDataPoint[] {
  if (granularity === 'daily') return data

  const buckets = new Map<string, CapacityDataPoint[]>()

  for (const point of data) {
    const date = new Date(point.date)
    let key: string

    if (granularity === 'weekly') {
      // ISO week start (Monday)
      const day = date.getDay()
      const diff = date.getDate() - day + (day === 0 ? -6 : 1)
      const weekStart = new Date(date.setDate(diff))
      key = weekStart.toISOString().split('T')[0]
    } else if (granularity === 'monthly') {
      key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
    } else {
      // quarterly
      const quarter = Math.floor(date.getMonth() / 3) + 1
      key = `${date.getFullYear()}-Q${quarter}`
    }

    if (!buckets.has(key)) {
      buckets.set(key, [])
    }
    buckets.get(key)!.push(point)
  }

  const aggregated: CapacityDataPoint[] = []
  for (const [key, points] of buckets) {
    const avgTotalStaff = points.reduce((s, p) => s + p.totalStaff, 0) / points.length
    const avgScheduledStaff = points.reduce((s, p) => s + p.scheduledStaff, 0) / points.length
    const avgOnLeave = points.reduce((s, p) => s + p.onLeave, 0) / points.length
    const totalCreated = points.reduce((s, p) => s + p.casesCreated, 0)
    const totalResolved = points.reduce((s, p) => s + p.casesResolved, 0)

    aggregated.push({
      date: key,
      totalStaff: Math.round(avgTotalStaff),
      scheduledStaff: Math.round(avgScheduledStaff),
      utilizationRate: avgTotalStaff > 0 ? avgScheduledStaff / avgTotalStaff : 0,
      onLeave: Math.round(avgOnLeave),
      casesCreated: totalCreated,
      casesResolved: totalResolved,
      netFlow: totalCreated - totalResolved
    })
  }

  return aggregated.sort((a, b) => a.date.localeCompare(b.date))
}

export async function getCapacityOverview(c: Context<{ Bindings: Env }>): Promise<Response> {
  const db = c.env.DB
  const query = c.req.query() as QueryParams

  const { startDate, endDate } = getDateRange(query.start, query.end)
  const granularity = parseGranularity(query.granularity)
  const departments = query.department?.split(',').filter(Boolean) || []
  const regions = query.region?.split(',').filter(Boolean) || []

  try {
    // Build WHERE clause
    let whereClause = 'WHERE cd.date >= ? AND cd.date <= ?'
    const params: (string | number)[] = [startDate, endDate]

    if (departments.length > 0) {
      whereClause += ` AND d.name IN (${departments.map(() => '?').join(',')})`
      params.push(...departments)
    }

    if (regions.length > 0) {
      whereClause += ` AND d.region IN (${regions.map(() => '?').join(',')})`
      params.push(...regions)
    }

    // Query daily data with department join
    const sql = `
      SELECT 
        cd.date,
        SUM(cd.total_staff) as total_staff,
        SUM(cd.scheduled_staff) as scheduled_staff,
        SUM(cd.on_leave) as on_leave,
        SUM(cd.cases_created) as cases_created,
        SUM(cd.cases_resolved) as cases_resolved
      FROM capacity_daily cd
      JOIN departments d ON cd.department_id = d.tanda_id
      ${whereClause}
      GROUP BY cd.date
      ORDER BY cd.date
    `

    const result = await db.prepare(sql).bind(...params).all()

    const dailyData: CapacityDataPoint[] = (result.results as any[]).map(row => ({
      date: row.date,
      totalStaff: row.total_staff || 0,
      scheduledStaff: row.scheduled_staff || 0,
      utilizationRate: row.total_staff > 0 ? (row.scheduled_staff || 0) / row.total_staff : 0,
      onLeave: row.on_leave || 0,
      casesCreated: row.cases_created || 0,
      casesResolved: row.cases_resolved || 0,
      netFlow: (row.cases_created || 0) - (row.cases_resolved || 0)
    }))

    const series = aggregateByGranularity(dailyData, granularity)

    // Calculate totals
    const totals = {
      avgTotalStaff: series.length > 0 
        ? Math.round(series.reduce((s, p) => s + p.totalStaff, 0) / series.length) 
        : 0,
      avgScheduledStaff: series.length > 0 
        ? Math.round(series.reduce((s, p) => s + p.scheduledStaff, 0) / series.length) 
        : 0,
      avgUtilizationRate: series.length > 0 
        ? series.reduce((s, p) => s + p.utilizationRate, 0) / series.length 
        : 0,
      totalCasesCreated: series.reduce((s, p) => s + p.casesCreated, 0),
      totalCasesResolved: series.reduce((s, p) => s + p.casesResolved, 0),
      totalNetFlow: series.reduce((s, p) => s + p.netFlow, 0)
    }

    const response: CapacityOverviewResponse = {
      period: {
        start: startDate,
        end: endDate,
        granularity
      },
      filters: {
        departments,
        regions
      },
      series,
      totals
    }

    return c.json(response)
  } catch (err) {
    console.error('[Capacity Overview] Error:', err)
    return c.json({
      error: 'Failed to fetch capacity overview',
      message: err instanceof Error ? err.message : 'Unknown error'
    }, 500)
  }
}
