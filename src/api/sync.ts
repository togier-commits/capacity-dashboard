/**
 * Sync Management API Handlers
 * POST /api/sync/trigger
 * GET /api/sync/status
 */

import { Context } from 'hono'
import type { Env } from '../types'
import { runDailySync, backfillHistory } from '../lib/sync-runner'

export async function triggerSync(c: Context<{ Bindings: Env }>): Promise<Response> {
  const body = await c.req.json().catch(() => ({})) as { backfillDays?: number }

  try {
    if (body.backfillDays && body.backfillDays > 0) {
      // Backfill historical data
      const result = await backfillHistory(c.env, Math.min(body.backfillDays, 365))
      return c.json({
        success: true,
        type: 'backfill',
        daysProcessed: result.daysProcessed,
        errors: result.errors
      })
    } else {
      // Normal daily sync
      const result = await runDailySync(c.env)
      return c.json({
        success: true,
        type: 'daily',
        departments: result.departments,
        staff: result.staff,
        capacity: result.capacity
      })
    }
  } catch (err) {
    console.error('[Sync Trigger] Error:', err)
    return c.json({
      success: false,
      error: err instanceof Error ? err.message : 'Unknown error'
    }, 500)
  }
}

export async function getSyncStatus(c: Context<{ Bindings: Env }>): Promise<Response> {
  const db = c.env.DB

  try {
    // Get recent sync logs
    const result = await db.prepare(`
      SELECT 
        sync_type,
        started_at,
        completed_at,
        records_processed,
        status,
        error_message
      FROM sync_log
      ORDER BY started_at DESC
      LIMIT 20
    `).all()

    // Get last successful sync per type
    const lastSuccessful = await db.prepare(`
      SELECT 
        sync_type,
        MAX(completed_at) as last_success
      FROM sync_log
      WHERE status = 'success'
      GROUP BY sync_type
    `).all()

    return c.json({
      recentSyncs: result.results,
      lastSuccessful: lastSuccessful.results
    })
  } catch (err) {
    console.error('[Sync Status] Error:', err)
    return c.json({
      error: 'Failed to fetch sync status',
      message: err instanceof Error ? err.message : 'Unknown error'
    }, 500)
  }
}
