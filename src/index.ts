import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from './types'

// API handlers
import { getCapacityOverview } from './api/overview'
import { getYoYComparison } from './api/yoy'
import { getTeamCapacity } from './api/team'
import { getDepartments } from './api/departments'
import { triggerSync, getSyncStatus } from './api/sync'

// Sync jobs
import { runDailySync } from './lib/sync-runner'

const app = new Hono<{ Bindings: Env }>()

// CORS for dashboard
app.use('*', cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
}))

// Health check
app.get('/', (c) => {
  return c.json({
    name: 'Capacity Dashboard API',
    version: '1.0.0',
    status: 'healthy',
    timestamp: new Date().toISOString()
  })
})

// API routes
app.get('/api/capacity/overview', getCapacityOverview)
app.get('/api/capacity/yoy', getYoYComparison)
app.get('/api/capacity/by-team', getTeamCapacity)
app.get('/api/departments', getDepartments)

// Sync management
app.post('/api/sync/trigger', triggerSync)
app.get('/api/sync/status', getSyncStatus)

// Static dashboard (served from /static)
app.get('/dashboard', async (c) => {
  // Will serve static HTML dashboard
  return c.html(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Capacity Dashboard</title>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <script src="https://cdn.tailwindcss.com"></script>
      <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    </head>
    <body class="bg-gray-900 text-white">
      <div id="app" class="container mx-auto px-4 py-8">
        <h1 class="text-3xl font-bold mb-8">Capacity Dashboard</h1>
        <p class="text-gray-400">Loading...</p>
      </div>
      <script src="/static/dashboard.js"></script>
    </body>
    </html>
  `)
})

// Export for Cloudflare Workers
export default {
  fetch: app.fetch,
  
  // Cron trigger handler
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    console.log('[CRON] Daily sync triggered at', new Date().toISOString())
    ctx.waitUntil(runDailySync(env))
  }
}
