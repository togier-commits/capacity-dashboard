/**
 * Departments API Handler
 * GET /api/departments
 */

import { Context } from 'hono'
import type { Env, DepartmentListResponse } from '../types'

export async function getDepartments(c: Context<{ Bindings: Env }>): Promise<Response> {
  const db = c.env.DB

  try {
    const result = await db.prepare(`
      SELECT tanda_id as id, name, region
      FROM departments
      ORDER BY name
    `).all()

    const response: DepartmentListResponse = {
      departments: (result.results as any[]).map(row => ({
        id: row.id,
        name: row.name,
        region: row.region
      }))
    }

    return c.json(response)
  } catch (err) {
    console.error('[Departments] Error:', err)
    return c.json({
      error: 'Failed to fetch departments',
      message: err instanceof Error ? err.message : 'Unknown error'
    }, 500)
  }
}
