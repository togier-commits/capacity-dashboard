/**
 * Year-over-Year Comparison API Handler
 * GET /api/capacity/yoy
 */

import { Context } from 'hono'
import type { Env, YoYComparisonResponse, CapacityDataPoint } from '../types'

type Granularity = 'daily' | 'weekly' | 'monthly' | 'quarterly'

function parseGranularity(g?: string): Granularity {
  if (g === 'weekly' || g === 'monthly' || g === 'quarterly') return g
  return 'daily'
}

function shiftDateByYear(dateStr: string, years: number): string {
  const date = new Date(dateStr)
  date.setFullYear(date.getFullYear() + years)
  return date.toISOString().split('T')[0]
}

export async function getYoYComparison(c: Context<{ Bindings: Env }>): Promise<Response> {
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
  
  const granularity = parseGranularity(query.granularity)

  // Calculate previous year dates
  const prevStartDate = shiftDateByYear(startDate, -1)
  const prevEndDate = shiftDateByYear(endDate, -1)

  try {
    // Query current period
    const currentSql = `
      SELECT 
        date,
        SUM(total_staff) as total_staff,
        SUM(scheduled_staff) as scheduled_staff,
        SUM(on_leave) as on_leave,
        SUM(cases_created) as cases_created,
        SUM(cases_resolved) as cases_resolved
      FROM capacity_daily
      WHERE date >= ? AND date <= ?
      GROUP BY date
      ORDER BY date
    `
    const currentResult = await db.prepare(currentSql).bind(startDate, endDate).all()

    // Query previous year period
    const prevResult = await db.prepare(currentSql).bind(prevStartDate, prevEndDate).all()

    const mapToDataPoints = (rows: any[]): CapacityDataPoint[] => 
      rows.map(row => ({
        date: row.date,
        totalStaff: row.total_staff || 0,
        scheduledStaff: row.scheduled_staff || 0,
        utilizationRate: row.total_staff > 0 ? (row.scheduled_staff || 0) / row.total_staff : 0,
        onLeave: row.on_leave || 0,
        casesCreated: row.cases_created || 0,
        casesResolved: row.cases_resolved || 0,
        netFlow: (row.cases_created || 0) - (row.cases_resolved || 0)
      }))

    const current = mapToDataPoints(currentResult.results as any[])
    const previous = mapToDataPoints(prevResult.results as any[])

    // Calculate change metrics
    const avgCurrent = {
      staff: current.length > 0 ? current.reduce((s, p) => s + p.totalStaff, 0) / current.length : 0,
      utilization: current.length > 0 ? current.reduce((s, p) => s + p.utilizationRate, 0) / current.length : 0,
      created: current.reduce((s, p) => s + p.casesCreated, 0),
      resolved: current.reduce((s, p) => s + p.casesResolved, 0)
    }

    const avgPrevious = {
      staff: previous.length > 0 ? previous.reduce((s, p) => s + p.totalStaff, 0) / previous.length : 0,
      utilization: previous.length > 0 ? previous.reduce((s, p) => s + p.utilizationRate, 0) / previous.length : 0,
      created: previous.reduce((s, p) => s + p.casesCreated, 0),
      resolved: previous.reduce((s, p) => s + p.casesResolved, 0)
    }

    const percentChange = (curr: number, prev: number): number => {
      if (prev === 0) return curr > 0 ? 100 : 0
      return Math.round(((curr - prev) / prev) * 100)
    }

    const response: YoYComparisonResponse = {
      period: {
        start: startDate,
        end: endDate,
        granularity
      },
      current,
      previous,
      change: {
        avgStaffChange: percentChange(avgCurrent.staff, avgPrevious.staff),
        avgUtilizationChange: percentChange(avgCurrent.utilization, avgPrevious.utilization),
        casesCreatedChange: percentChange(avgCurrent.created, avgPrevious.created),
        casesResolvedChange: percentChange(avgCurrent.resolved, avgPrevious.resolved)
      }
    }

    return c.json(response)
  } catch (err) {
    console.error('[YoY Comparison] Error:', err)
    return c.json({
      error: 'Failed to fetch YoY comparison',
      message: err instanceof Error ? err.message : 'Unknown error'
    }, 500)
  }
}
