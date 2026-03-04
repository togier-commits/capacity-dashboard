/**
 * Capacity Dashboard Frontend
 */

const API_BASE = ''

// State
let state = {
  startDate: null,
  endDate: null,
  granularity: 'daily',
  departments: [],
  selectedDepartments: [],
  regions: [],
  selectedRegions: [],
  data: null,
  yoyData: null,
  showYoY: false
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  initializeDates()
  await loadDepartments()
  renderControls()
  await loadData()
})

function initializeDates() {
  const now = new Date()
  state.endDate = now.toISOString().split('T')[0]
  const start = new Date(now)
  start.setDate(start.getDate() - 30)
  state.startDate = start.toISOString().split('T')[0]
}

async function loadDepartments() {
  try {
    const res = await fetch(`${API_BASE}/api/departments`)
    const data = await res.json()
    state.departments = data.departments || []
    state.regions = [...new Set(data.departments.map(d => d.region).filter(Boolean))]
  } catch (err) {
    console.error('Failed to load departments:', err)
  }
}

async function loadData() {
  const app = document.getElementById('app')
  app.innerHTML = '<p class="text-gray-400">Loading...</p>'

  try {
    const params = new URLSearchParams({
      start: state.startDate,
      end: state.endDate,
      granularity: state.granularity
    })
    
    if (state.selectedDepartments.length > 0) {
      params.set('department', state.selectedDepartments.join(','))
    }
    if (state.selectedRegions.length > 0) {
      params.set('region', state.selectedRegions.join(','))
    }

    const res = await fetch(`${API_BASE}/api/capacity/overview?${params}`)
    state.data = await res.json()

    if (state.showYoY) {
      const yoyRes = await fetch(`${API_BASE}/api/capacity/yoy?${params}`)
      state.yoyData = await yoyRes.json()
    }

    render()
  } catch (err) {
    console.error('Failed to load data:', err)
    app.innerHTML = `<p class="text-red-400">Error loading data: ${err.message}</p>`
  }
}

function renderControls() {
  const controlsHtml = `
    <div class="bg-gray-800 rounded-lg p-4 mb-6">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div>
          <label class="block text-sm text-gray-400 mb-1">Start Date</label>
          <input type="date" id="startDate" value="${state.startDate}" 
            class="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white">
        </div>
        <div>
          <label class="block text-sm text-gray-400 mb-1">End Date</label>
          <input type="date" id="endDate" value="${state.endDate}"
            class="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white">
        </div>
        <div>
          <label class="block text-sm text-gray-400 mb-1">Granularity</label>
          <select id="granularity" 
            class="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white">
            <option value="daily" ${state.granularity === 'daily' ? 'selected' : ''}>Daily</option>
            <option value="weekly" ${state.granularity === 'weekly' ? 'selected' : ''}>Weekly</option>
            <option value="monthly" ${state.granularity === 'monthly' ? 'selected' : ''}>Monthly</option>
            <option value="quarterly" ${state.granularity === 'quarterly' ? 'selected' : ''}>Quarterly</option>
          </select>
        </div>
        <div class="flex items-end">
          <label class="flex items-center cursor-pointer">
            <input type="checkbox" id="showYoY" ${state.showYoY ? 'checked' : ''}
              class="mr-2 w-4 h-4">
            <span class="text-sm text-gray-300">Show YoY Comparison</span>
          </label>
        </div>
      </div>
      
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
        <div>
          <label class="block text-sm text-gray-400 mb-1">Departments</label>
          <select id="departments" multiple
            class="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white h-24">
            ${state.departments.map(d => `
              <option value="${d.name}" ${state.selectedDepartments.includes(d.name) ? 'selected' : ''}>
                ${d.name}${d.region ? ` (${d.region})` : ''}
              </option>
            `).join('')}
          </select>
        </div>
        <div>
          <label class="block text-sm text-gray-400 mb-1">Regions</label>
          <select id="regions" multiple
            class="w-full bg-gray-700 border border-gray-600 rounded px-3 py-2 text-white h-24">
            ${state.regions.map(r => `
              <option value="${r}" ${state.selectedRegions.includes(r) ? 'selected' : ''}>
                ${r}
              </option>
            `).join('')}
          </select>
        </div>
      </div>
      
      <div class="mt-4">
        <button id="applyFilters" 
          class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded">
          Apply Filters
        </button>
      </div>
    </div>
  `

  const app = document.getElementById('app')
  app.innerHTML = `
    <h1 class="text-3xl font-bold mb-8">Capacity Dashboard</h1>
    ${controlsHtml}
    <div id="content"></div>
  `

  // Event listeners
  document.getElementById('applyFilters').addEventListener('click', () => {
    state.startDate = document.getElementById('startDate').value
    state.endDate = document.getElementById('endDate').value
    state.granularity = document.getElementById('granularity').value
    state.showYoY = document.getElementById('showYoY').checked
    state.selectedDepartments = Array.from(document.getElementById('departments').selectedOptions).map(o => o.value)
    state.selectedRegions = Array.from(document.getElementById('regions').selectedOptions).map(o => o.value)
    loadData()
  })
}

function render() {
  if (!state.data) return

  const { series, totals, period } = state.data
  
  const content = document.getElementById('content')
  content.innerHTML = `
    <!-- Summary Cards -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
      ${renderCard('Avg Staff', totals.avgTotalStaff, null, 'blue')}
      ${renderCard('Avg Scheduled', totals.avgScheduledStaff, `${(totals.avgUtilizationRate * 100).toFixed(1)}% util`, 'green')}
      ${renderCard('Cases Created', totals.totalCasesCreated, null, 'yellow')}
      ${renderCard('Cases Resolved', totals.totalCasesResolved, `Net: ${totals.totalNetFlow > 0 ? '+' : ''}${totals.totalNetFlow}`, totals.totalNetFlow > 0 ? 'red' : 'green')}
    </div>
    
    ${state.showYoY && state.yoyData ? renderYoYSummary() : ''}
    
    <!-- Charts -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
      <div class="bg-gray-800 rounded-lg p-4">
        <h3 class="text-lg font-semibold mb-4">Staff & Utilization</h3>
        <canvas id="staffChart" height="200"></canvas>
      </div>
      <div class="bg-gray-800 rounded-lg p-4">
        <h3 class="text-lg font-semibold mb-4">Cases Created vs Resolved</h3>
        <canvas id="casesChart" height="200"></canvas>
      </div>
    </div>
    
    <!-- Data Table -->
    <div class="bg-gray-800 rounded-lg p-4">
      <h3 class="text-lg font-semibold mb-4">Detail View</h3>
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="text-left text-gray-400 border-b border-gray-700">
              <th class="pb-2">Date</th>
              <th class="pb-2">Total Staff</th>
              <th class="pb-2">Scheduled</th>
              <th class="pb-2">Utilization</th>
              <th class="pb-2">Created</th>
              <th class="pb-2">Resolved</th>
              <th class="pb-2">Net Flow</th>
            </tr>
          </thead>
          <tbody>
            ${series.map(row => `
              <tr class="border-b border-gray-700">
                <td class="py-2">${row.date}</td>
                <td class="py-2">${row.totalStaff}</td>
                <td class="py-2">${row.scheduledStaff}</td>
                <td class="py-2">${(row.utilizationRate * 100).toFixed(1)}%</td>
                <td class="py-2">${row.casesCreated}</td>
                <td class="py-2">${row.casesResolved}</td>
                <td class="py-2 ${row.netFlow > 0 ? 'text-red-400' : 'text-green-400'}">
                  ${row.netFlow > 0 ? '+' : ''}${row.netFlow}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `

  renderCharts(series)
}

function renderCard(title, value, subtitle, color) {
  const colors = {
    blue: 'border-blue-500',
    green: 'border-green-500',
    yellow: 'border-yellow-500',
    red: 'border-red-500'
  }
  return `
    <div class="bg-gray-800 rounded-lg p-4 border-l-4 ${colors[color]}">
      <div class="text-gray-400 text-sm">${title}</div>
      <div class="text-2xl font-bold">${typeof value === 'number' ? value.toLocaleString() : value}</div>
      ${subtitle ? `<div class="text-sm text-gray-500">${subtitle}</div>` : ''}
    </div>
  `
}

function renderYoYSummary() {
  if (!state.yoyData) return ''
  const { change } = state.yoyData
  
  const formatChange = (val) => {
    const sign = val > 0 ? '+' : ''
    const color = val > 0 ? 'text-green-400' : val < 0 ? 'text-red-400' : 'text-gray-400'
    return `<span class="${color}">${sign}${val}%</span>`
  }
  
  return `
    <div class="bg-gray-800 rounded-lg p-4 mb-6">
      <h3 class="text-lg font-semibold mb-2">Year-over-Year Change</h3>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
        <div>Staff: ${formatChange(change.avgStaffChange)}</div>
        <div>Utilization: ${formatChange(change.avgUtilizationChange)}</div>
        <div>Cases Created: ${formatChange(change.casesCreatedChange)}</div>
        <div>Cases Resolved: ${formatChange(change.casesResolvedChange)}</div>
      </div>
    </div>
  `
}

function renderCharts(series) {
  const labels = series.map(s => s.date)
  
  // Staff Chart
  new Chart(document.getElementById('staffChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Total Staff',
          data: series.map(s => s.totalStaff),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          fill: true
        },
        {
          label: 'Scheduled',
          data: series.map(s => s.scheduledStaff),
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: '#9ca3af' } } },
      scales: {
        x: { ticks: { color: '#9ca3af' }, grid: { color: '#374151' } },
        y: { ticks: { color: '#9ca3af' }, grid: { color: '#374151' } }
      }
    }
  })

  // Cases Chart
  new Chart(document.getElementById('casesChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Created',
          data: series.map(s => s.casesCreated),
          backgroundColor: '#f59e0b'
        },
        {
          label: 'Resolved',
          data: series.map(s => s.casesResolved),
          backgroundColor: '#10b981'
        }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: '#9ca3af' } } },
      scales: {
        x: { ticks: { color: '#9ca3af' }, grid: { color: '#374151' } },
        y: { ticks: { color: '#9ca3af' }, grid: { color: '#374151' } }
      }
    }
  })
}
