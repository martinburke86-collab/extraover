import { createClient } from '@libsql/client'
import path from 'path'
import { relinkSql } from './elementLink'

// Use Turso hosted DB in production, local SQLite in development
const isProduction = process.env.TURSO_DATABASE_URL && process.env.TURSO_AUTH_TOKEN

export const db = createClient(
  isProduction
    ? {
        url:       process.env.TURSO_DATABASE_URL!,
        authToken: process.env.TURSO_AUTH_TOKEN!,
      }
    : {
        url: `file:${path.join(process.cwd(), 'cvr.db')}`,
      }
)

// A schema statement that did not apply, and why
export interface MigrationFailure { statement: string; error: string }

// Kept on globalThis because Next.js can load this file more than once in a
// process (pages and API routes are bundled apart), and each copy would
// otherwise run the setup and hold its own list of failures
const state: { ready: Promise<void> | null; migrationFailures: MigrationFailure[] } =
  ((globalThis as any).__extraoverDb ??= { ready: null, migrationFailures: [] })

// Schema setup runs once per server process (a cold start), not once per
// request: it is about 20 round trips to the database. A failed run is retried.
export function initDB(): Promise<void> {
  if (!state.ready) state.ready = setupDB().catch(err => { state.ready = null; throw err })
  return state.ready
}

async function setupDB() {
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      client TEXT,
      contract_type TEXT,
      prepared_by TEXT,
      contract_sum REAL DEFAULT 0,
      approved_vars REAL DEFAULT 0,
      original_budget REAL DEFAULT 0,
      original_margin REAL DEFAULT 0,
      gifa REAL DEFAULT 0,
      contract_start TEXT,
      contract_finish TEXT,
      revised_start TEXT,
      revised_finish TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cost_codes (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      code TEXT NOT NULL,
      description TEXT NOT NULL,
      trade TEXT NOT NULL,
      category TEXT NOT NULL,
      notes TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, code)
    );

    CREATE TABLE IF NOT EXISTS trades (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      code_prefix TEXT,
      sort_order INTEGER DEFAULT 0,
      value_certified REAL DEFAULT 0,
      vars_not_agreed REAL DEFAULT 0,
      adjustments REAL DEFAULT 0,
      forecast_method TEXT DEFAULT 'budget_remaining',
      forecast_hard_key REAL,
      budget REAL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, name)
    );

    CREATE TABLE IF NOT EXISTS cost_lines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      period_id TEXT,
      cost_code_id TEXT NOT NULL,
      posted_cost REAL DEFAULT 0,
      accruals REAL DEFAULT 0,
      sub_recon REAL DEFAULT 0,
      notes TEXT,
      variation_id TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (cost_code_id) REFERENCES cost_codes(id)
    );

    CREATE TABLE IF NOT EXISTS committed_lines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      cost_code_id TEXT NOT NULL,
      supplier TEXT,
      description TEXT,
      status TEXT DEFAULT 'Placed',
      quantity REAL,
      unit TEXT,
      unit_rate REAL,
      total REAL DEFAULT 0,
      notes TEXT,
      variation_id TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (cost_code_id) REFERENCES cost_codes(id)
    );

    CREATE TABLE IF NOT EXISTS forecast_lines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      cost_code_id TEXT NOT NULL,
      parent_id TEXT,
      sort_order INTEGER DEFAULT 0,
      supplier TEXT,
      status TEXT DEFAULT 'Estimate',
      factor REAL,
      quantity REAL,
      unit TEXT,
      rate REAL,
      total REAL DEFAULT 0,
      comment TEXT,
      variation_id TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (cost_code_id) REFERENCES cost_codes(id),
      FOREIGN KEY (parent_id) REFERENCES forecast_lines(id)
    );

    CREATE TABLE IF NOT EXISTS subcontractors (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      retention_pct REAL DEFAULT 3,
      rct_rate REAL DEFAULT 20,
      tax_clearance_expiry TEXT,
      insurance_expiry TEXT,
      final_account_status TEXT DEFAULT 'Open',
      final_account_value REAL,
      order_value REAL,
      notes TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, name)
    );

    CREATE TABLE IF NOT EXISTS sub_certs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      subcontractor_id TEXT NOT NULL,
      cert_no INTEGER NOT NULL,
      cert_date TEXT,
      gross_cumulative REAL DEFAULT 0,
      retention_pct REAL DEFAULT 3,
      rct_rate REAL DEFAULT 20,
      cost_code_id TEXT,
      variation_id TEXT,
      status TEXT DEFAULT 'Certified',
      paid_date TEXT,
      notes TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (subcontractor_id) REFERENCES subcontractors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS value_periods (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      period_id TEXT,
      cumul_claimed REAL DEFAULT 0,
      cumul_certified REAL DEFAULT 0,
      front_loading REAL DEFAULT 0,
      unapproved_claims REAL DEFAULT 0,
      other_adjustments REAL DEFAULT 0,
      revenue_received REAL DEFAULT 0,
      total_paid REAL DEFAULT 0,
      risk_value REAL DEFAULT 0,
      opportunity_value REAL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS report_periods (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      label TEXT NOT NULL,
      period_date TEXT NOT NULL,
      is_current INTEGER DEFAULT 0,
      locked_at TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS period_snapshots (
      id TEXT PRIMARY KEY,
      period_id TEXT UNIQUE NOT NULL,
      efc REAL,
      forecast_margin REAL,
      total_ctd REAL,
      total_claimed REAL,
      cash_position REAL,
      over_under_claim REAL,
      trade_pl TEXT,
      FOREIGN KEY (period_id) REFERENCES report_periods(id)
    );

    CREATE TABLE IF NOT EXISTS prelim_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      section TEXT NOT NULL DEFAULT 'General',
      cost_code TEXT,
      description TEXT NOT NULL,
      budget REAL DEFAULT 0,
      ctd REAL DEFAULT 0,
      committed REAL DEFAULT 0,
      qty REAL DEFAULT 1,
      unit TEXT DEFAULT 'Weeks',
      rate REAL DEFAULT 0,
      utilisation_pct REAL DEFAULT 100,
      start_week INTEGER DEFAULT 1,
      finish_week INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      notes TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

        CREATE TABLE IF NOT EXISTS s_curve_rows (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      month_label TEXT NOT NULL,
      month_date TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      cumul_claimed REAL DEFAULT 0,
      cumul_certified REAL DEFAULT 0,
      cumul_cost REAL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS variations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      ref TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT DEFAULT 'Submitted',
      date_submitted TEXT,
      date_approved TEXT,
      income_value REAL DEFAULT 0,
      cost_estimate REAL DEFAULT 0,
      cost_actual REAL DEFAULT 0,
      notes TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );


    CREATE TABLE IF NOT EXISTS global_elements (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS global_trades (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS breakdowns (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      parent_type TEXT NOT NULL,
      parent_field TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      description TEXT,
      qty REAL DEFAULT 1,
      unit TEXT DEFAULT 'nr',
      rate REAL DEFAULT 0,
      amount REAL DEFAULT 0,
      cost_code TEXT,
      trade TEXT,
      element TEXT,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      hashed_password TEXT NOT NULL,
      global_role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(user_id, project_id)
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      category TEXT NOT NULL,
      action TEXT NOT NULL,
      record_label TEXT,
      field TEXT,
      old_value TEXT,
      new_value TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

  `)
  await runMigrations()
}

export function cuid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// What failed on this server's last run, read by the health checks so a
// failure shows on the dashboard and not only in the server log
export function getMigrationFailures(): MigrationFailure[] { return state.migrationFailures }

// "duplicate column name" is SQLite saying an ADD COLUMN has already run, the
// one expected error. CREATE ... IF NOT EXISTS never errors when applied
const ALREADY_APPLIED = /duplicate column name/i

// Runs each statement in order. An already-applied one is passed over quietly.
// Any other error is logged and returned, and the rest still run so the app
// stays up. Adds only: nothing here drops a table or changes a figure. The one
// UPDATE in the list fills the cost code element link and nothing else (v66)
export async function applyMigrations(statements: string[], client: Pick<typeof db, 'execute'> = db): Promise<MigrationFailure[]> {
  const failures: MigrationFailure[] = []
  for (const sql of statements) {
    try { await client.execute(sql) } catch (err: any) {
      const error = String(err?.message ?? err)
      if (ALREADY_APPLIED.test(error)) continue
      const statement = sql.trim().split('\n')[0].replace(/\s*\($/, '')
      failures.push({ statement, error })
      console.error(`Migration failed: ${statement}: ${error}`)
    }
  }
  return failures
}

// Run lightweight column migrations on every cold start
export async function runMigrations() {
  const cols = [
    `ALTER TABLE subcontractors ADD COLUMN order_value REAL`,
    `ALTER TABLE projects ADD COLUMN retention_pct REAL DEFAULT 3`,
    `ALTER TABLE projects ADD COLUMN defects_months INTEGER DEFAULT 12`,
    `ALTER TABLE cost_lines ADD COLUMN variation_id TEXT`,
    `ALTER TABLE committed_lines ADD COLUMN variation_id TEXT`,
    `ALTER TABLE forecast_lines ADD COLUMN variation_id TEXT`,
    `ALTER TABLE projects ADD COLUMN gifa REAL DEFAULT 0`,
    `ALTER TABLE variations ADD COLUMN instructed_by TEXT`,
    `ALTER TABLE variations ADD COLUMN category TEXT`,
    `ALTER TABLE variations ADD COLUMN date_instructed TEXT`,
    `ALTER TABLE variations ADD COLUMN pct_complete REAL DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS cashflow_bands (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      trade_name TEXT NOT NULL,
      start_date TEXT,
      finish_date TEXT,
      s_curve_shape INTEGER DEFAULT 3,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, trade_name)
    )`,
    `ALTER TABLE value_periods ADD COLUMN app_ref TEXT`,
    `ALTER TABLE projects ADD COLUMN earned_value_pct REAL DEFAULT 0`,
    `ALTER TABLE projects ADD COLUMN cashflow_income_lag INTEGER DEFAULT 1`,
    `ALTER TABLE cashflow_bands ADD COLUMN s_curve_shape INTEGER DEFAULT 3`,
    `ALTER TABLE audit_log ADD COLUMN user_name TEXT`,
    `ALTER TABLE projects ADD COLUMN terminology TEXT`,
    `ALTER TABLE prelim_items ADD COLUMN stage TEXT NOT NULL DEFAULT 'Construction'`,
    `CREATE TABLE IF NOT EXISTS cashflow_month_overrides (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      trade_name TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, trade_name, month)
    )`,
    `CREATE TABLE IF NOT EXISTS cashflow_income_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      label TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, label, month)
    )`,
    // v56: wrong-password count per email, so sign-in can pause after too many
    `CREATE TABLE IF NOT EXISTS login_attempts (email TEXT NOT NULL, at INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS login_attempts_email ON login_attempts (email, at)`,
    // v59: how a lump prelim item's Qty x Rate is read. Rows made before v59
    // keep 'remaining', so no existing forecast moves. New rows are written 'total'
    `ALTER TABLE prelim_items ADD COLUMN lump_basis TEXT NOT NULL DEFAULT 'remaining'`,
    // v62: approved value and expected recovery per variation. Both blank on
    // existing rows, which reads as before: approved is the claim once the
    // status is Approved, and nothing unapproved is counted
    `ALTER TABLE variations ADD COLUMN approved_value REAL`,
    `ALTER TABLE variations ADD COLUMN expected_recovery REAL`,
    // v66: a cost code is tied to its element by id. The name stays on the
    // code as a copy. The second statement fills the link from that name on
    // every start: it sets the link only, and finds nothing to do once filled
    `ALTER TABLE cost_codes ADD COLUMN trade_id TEXT`,
    relinkSql(false),
    // v67: claims that are not variations (loss and expense, delay) sit in the
    // same table, told apart by kind. Every existing row is a variation
    `ALTER TABLE variations ADD COLUMN kind TEXT NOT NULL DEFAULT 'variation'`,
    `ALTER TABLE variations ADD COLUMN date_notified TEXT`,
    `ALTER TABLE variations ADD COLUMN days_claimed REAL`,
    `ALTER TABLE variations ADD COLUMN days_awarded REAL`,
  ]
  state.migrationFailures = await applyMigrations(cols)
}

// ── Prelims table (add to initDB) ─────────────────────────────────────────
export async function initPrelimsTable() {
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS prelim_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      stage TEXT NOT NULL DEFAULT 'Construction',
      section TEXT,
      description TEXT NOT NULL,
      cost_code TEXT,
      budget REAL DEFAULT 0,
      cost_to_date REAL DEFAULT 0,
      committed REAL DEFAULT 0,
      utilisation REAL DEFAULT 1,
      qty REAL,
      unit TEXT,
      rate REAL,
      start_wk INTEGER,
      finish_wk INTEGER,
      comments TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS variations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      ref TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT DEFAULT 'Submitted',
      date_submitted TEXT,
      date_approved TEXT,
      income_value REAL DEFAULT 0,
      cost_estimate REAL DEFAULT 0,
      cost_actual REAL DEFAULT 0,
      notes TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );


    CREATE TABLE IF NOT EXISTS global_elements (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS global_trades (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS breakdowns (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      parent_type TEXT NOT NULL,
      parent_field TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      description TEXT,
      qty REAL DEFAULT 1,
      unit TEXT DEFAULT 'nr',
      rate REAL DEFAULT 0,
      amount REAL DEFAULT 0,
      cost_code TEXT,
      trade TEXT,
      element TEXT,
      notes TEXT
    );

  `)
}
