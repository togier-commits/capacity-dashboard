-- Capacity Dashboard Initial Schema
-- Migration: 0001_initial_schema.sql

-- TANDA departments (skill groups)
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanda_id INTEGER UNIQUE NOT NULL,
  name TEXT NOT NULL,
  region TEXT,
  synced_at TEXT
);

-- Staff roster (from TANDA users)
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tanda_user_id INTEGER UNIQUE NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  manager_tanda_id INTEGER,
  department_ids TEXT,
  is_active INTEGER DEFAULT 1,
  synced_at TEXT
);

-- Daily capacity snapshot (one row per department + date)
CREATE TABLE IF NOT EXISTS capacity_daily (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  department_id INTEGER NOT NULL,
  total_staff INTEGER DEFAULT 0,
  scheduled_staff INTEGER DEFAULT 0,
  on_leave INTEGER DEFAULT 0,
  cases_created INTEGER DEFAULT 0,
  cases_resolved INTEGER DEFAULT 0,
  utilization_rate REAL,
  net_flow INTEGER,
  synced_at TEXT,
  UNIQUE(date, department_id)
);

-- Team-level breakdown (manager's direct reports)
CREATE TABLE IF NOT EXISTS capacity_by_team (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  manager_tanda_id INTEGER NOT NULL,
  manager_name TEXT,
  total_staff INTEGER DEFAULT 0,
  scheduled_staff INTEGER DEFAULT 0,
  cases_created INTEGER DEFAULT 0,
  cases_resolved INTEGER DEFAULT 0,
  synced_at TEXT,
  UNIQUE(date, manager_tanda_id)
);

-- Sync log for debugging
CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sync_type TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  records_processed INTEGER DEFAULT 0,
  status TEXT DEFAULT 'running',
  error_message TEXT
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_capacity_daily_date ON capacity_daily(date);
CREATE INDEX IF NOT EXISTS idx_capacity_daily_dept ON capacity_daily(department_id);
CREATE INDEX IF NOT EXISTS idx_capacity_by_team_date ON capacity_by_team(date);
CREATE INDEX IF NOT EXISTS idx_capacity_by_team_manager ON capacity_by_team(manager_tanda_id);
CREATE INDEX IF NOT EXISTS idx_staff_manager ON staff(manager_tanda_id);
CREATE INDEX IF NOT EXISTS idx_sync_log_type ON sync_log(sync_type, started_at);
