-- A database as ExtraOver v64 left it: the full schema, one user and two
-- projects. Cost codes hold their element by name only (no trade_id column).
-- Made from a v64 build, see tests/elementLink.test.mjs. Do not edit by hand.
CREATE TABLE audit_log (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      category TEXT NOT NULL,
      action TEXT NOT NULL,
      record_label TEXT,
      field TEXT,
      old_value TEXT,
      new_value TEXT, user_name TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
CREATE TABLE breakdowns (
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
CREATE TABLE cashflow_bands (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      trade_name TEXT NOT NULL,
      start_date TEXT,
      finish_date TEXT,
      s_curve_shape INTEGER DEFAULT 3,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, trade_name)
    );
CREATE TABLE cashflow_income_items (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      label TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, label, month)
    );
CREATE TABLE cashflow_month_overrides (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      trade_name TEXT NOT NULL,
      month TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, trade_name, month)
    );
CREATE TABLE committed_lines (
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
CREATE TABLE cost_codes (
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
CREATE TABLE cost_lines (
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
CREATE TABLE forecast_lines (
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
CREATE TABLE global_elements (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0
    );
CREATE TABLE global_trades (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER DEFAULT 0
    );
CREATE TABLE login_attempts (email TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE period_snapshots (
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
CREATE TABLE prelim_items (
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
      notes TEXT, stage TEXT NOT NULL DEFAULT 'Construction', lump_basis TEXT NOT NULL DEFAULT 'remaining',
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
CREATE TABLE projects (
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
    , retention_pct REAL DEFAULT 3, defects_months INTEGER DEFAULT 12, earned_value_pct REAL DEFAULT 0, cashflow_income_lag INTEGER DEFAULT 1, terminology TEXT);
CREATE TABLE report_periods (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      label TEXT NOT NULL,
      period_date TEXT NOT NULL,
      is_current INTEGER DEFAULT 0,
      locked_at TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
CREATE TABLE s_curve_rows (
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
CREATE TABLE sub_certs (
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
CREATE TABLE subcontractors (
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
CREATE TABLE trades (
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
CREATE TABLE user_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(user_id, project_id)
    );
CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      hashed_password TEXT NOT NULL,
      global_role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT DEFAULT (datetime('now'))
    );
CREATE TABLE value_periods (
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
      opportunity_value REAL DEFAULT 0, app_ref TEXT,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
CREATE TABLE variations (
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
      notes TEXT, instructed_by TEXT, category TEXT, date_instructed TEXT, pct_complete REAL DEFAULT 0, approved_value REAL, expected_recovery REAL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
CREATE INDEX login_attempts_email ON login_attempts (email, at);
INSERT INTO users (id, email, name, hashed_password, global_role, created_at) VALUES ('rc9voul2b1fmybyk3fh', 'o@example.com', 'o', '$2a$10$elLsatifL1rhLUkdz9ZXVO4PCV3vpYJ7qK8Ps48mpz/36xctBUFy2', 'owner', '2026-12-31 19:29:41');
INSERT INTO projects (id, name, code, client, contract_type, prepared_by, contract_sum, approved_vars, original_budget, original_margin, gifa, contract_start, contract_finish, revised_start, revised_finish, created_at, updated_at, retention_pct, defects_months, earned_value_pct, cashflow_income_lag, terminology) VALUES ('frh36ts2qifmybyk3lr', 'Tricky', 'TR', '', '', '', 900000, 0, 0, 0, 0, NULL, NULL, NULL, NULL, '2026-12-31 19:29:42', '2026-12-31 19:29:42', 3, 12, 0, 1, NULL);
INSERT INTO projects (id, name, code, client, contract_type, prepared_by, contract_sum, approved_vars, original_budget, original_margin, gifa, contract_start, contract_finish, revised_start, revised_finish, created_at, updated_at, retention_pct, defects_months, earned_value_pct, cashflow_income_lag, terminology) VALUES ('ilqelkotb7qmybyk3m8', 'Twin', 'TW', '', '', '', 900000, 0, 0, 0, 0, NULL, NULL, NULL, NULL, '2026-12-31 19:29:42', '2026-12-31 19:29:42', 3, 12, 0, 1, NULL);
INSERT INTO user_projects (id, user_id, project_id, role, created_at) VALUES ('4sxm0pjuu2fmybyk3mi', 'rc9voul2b1fmybyk3fh', 'ilqelkotb7qmybyk3m8', 'owner', '2026-12-31 19:29:42');
INSERT INTO user_projects (id, user_id, project_id, role, created_at) VALUES ('u15ykev48nrmybyk3m2', 'rc9voul2b1fmybyk3fh', 'frh36ts2qifmybyk3lr', 'owner', '2026-12-31 19:29:42');
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('2uadtvodvi2mybyk3lv', 'frh36ts2qifmybyk3lr', 'Preliminaries', 'A', 33, 0, 0, 0, 'prelims', NULL, 150000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('52nloweakuemybyk3lv', 'frh36ts2qifmybyk3lr', 'Drainage', '8.6', 31, 0, 0, 0, 'budget_remaining', NULL, 40000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('qwk5hdaqurmybyk3lu', 'frh36ts2qifmybyk3lr', 'Roof', '2.3', 4, 50000, 0, 0, 'forecast_sheet', NULL, 120000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('s1y98q9p38lmybyk3mb', 'ilqelkotb7qmybyk3m8', 'Drainage', '8.6', 31, 0, 0, 0, 'budget_remaining', NULL, 40000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('t2r6v4hoj2mybyk3mb', 'ilqelkotb7qmybyk3m8', 'Roof', '2.3', 4, 50000, 0, 0, 'forecast_sheet', NULL, 120000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('tu8dissvbfmybyk3lt', 'frh36ts2qifmybyk3lr', 'Structural Frame', '2.1', 2, 0, 0, 0, 'budget_remaining', NULL, 200000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('tw1', 'ilqelkotb7qmybyk3m8', 'Twin Only', 'X', 40, 0, 0, 0, 'budget_remaining', NULL, 5000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('ve6dd3ae9jmybyk3ma', 'ilqelkotb7qmybyk3m8', 'Upper Floors', '2.2', 3, 0, 0, 0, 'hard_key', 20000, 90000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('w7yic74jb7rmybyk3lu', 'frh36ts2qifmybyk3lr', 'Upper Floors', '2.2', 3, 0, 0, 0, 'hard_key', 20000, 90000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('wjiy684tfesmybyk3ma', 'ilqelkotb7qmybyk3m8', 'Structural Frame', '2.1', 2, 0, 0, 0, 'budget_remaining', NULL, 200000);
INSERT INTO trades (id, project_id, name, code_prefix, sort_order, value_certified, vars_not_agreed, adjustments, forecast_method, forecast_hard_key, budget) VALUES ('xbei6hv6qpmybyk3mc', 'ilqelkotb7qmybyk3m8', 'Preliminaries', 'A', 33, 0, 0, 0, 'prelims', NULL, 150000);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('2h7611rx9temybyk3s9', 'ilqelkotb7qmybyk3m8', 'D1', 'External Drainage D1', 'Drainage', 'Plant', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('2kd6eagmpxmybyk3ro', 'ilqelkotb7qmybyk3m8', 'F2', 'Frame F2', 'Structural Frame', 'Materials', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('3qb2020i78bmybyk3sd', 'ilqelkotb7qmybyk3m8', 'D2', 'External Drainage D2', 'Drainage', 'Materials', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('55pyjjbt7fmybyk3mx', 'frh36ts2qifmybyk3lr', 'F2', 'Frame F2', 'Fraem', 'Materials', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('67r2is568nmybyk3nj', 'frh36ts2qifmybyk3lr', 'P1', 'Preliminaries P1', 'Preliminaries', 'Labour', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('7bvjpnpe3eumybyk3n4', 'frh36ts2qifmybyk3lr', 'R1', 'Roof R1', 'Roof', 'Subcontractor', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('7jz1bxzxmxgmybyk3no', 'frh36ts2qifmybyk3lr', 'D1', 'External Drainage D1', 'Drainage', 'Plant', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('9s1u8l9k4n9mybyk3s2', 'ilqelkotb7qmybyk3m8', 'U1', 'Upper Floors U1', 'Upper Floors', 'Materials', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('db98j7e0jf9mybyk3mr', 'frh36ts2qifmybyk3lr', 'F1', 'Frame F1', 'Structural Frame', 'Subcontractor', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('fa1crvylegbmybyk3s5', 'ilqelkotb7qmybyk3m8', 'P1', 'Preliminaries P1', 'Preliminaries', 'Labour', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('ll5p9en2dymybyk3ru', 'ilqelkotb7qmybyk3m8', 'R1', 'Roof R1', 'Roof', 'Subcontractor', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('lxodlazm24lmybyk3n9', 'frh36ts2qifmybyk3lr', 'R2', 'Roof R2', 'roof', 'Labour', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('v8x5ltmyv8mybyk3rk', 'ilqelkotb7qmybyk3m8', 'F1', 'Frame F1', 'Structural Frame', 'Subcontractor', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('xyaa58l9gsmybyk3ry', 'ilqelkotb7qmybyk3m8', 'R2', 'Roof R2', 'Roof', 'Labour', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('zayayqjhrzomybyk3ns', 'frh36ts2qifmybyk3lr', 'D2', 'External Drainage D2', '', 'Materials', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('zuiffvtloabmybyk3ne', 'frh36ts2qifmybyk3lr', 'U1', 'Upper Floors U1', 'Upper Floors ', 'Materials', NULL);
INSERT INTO cost_codes (id, project_id, code, description, trade, category, notes) VALUES ('zz1', 'frh36ts2qifmybyk3lr', 'Z1', 'Other job name', 'Twin Only', 'Material', NULL);
INSERT INTO report_periods (id, project_id, label, period_date, is_current, locked_at) VALUES ('sdl2na1jvjmybyk3ls', 'frh36ts2qifmybyk3lr', 'December 2026', '2026-12-31', 1, NULL);
INSERT INTO report_periods (id, project_id, label, period_date, is_current, locked_at) VALUES ('z6mytc8gwxmybyk3m9', 'ilqelkotb7qmybyk3m8', 'December 2026', '2026-12-31', 1, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('1kek2ygf38zmybyk3op', 'frh36ts2qifmybyk3lr', NULL, '67r2is568nmybyk3nj', 30000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('1twbgfbkj6vmybyk3so', 'ilqelkotb7qmybyk3m8', NULL, 'll5p9en2dymybyk3ru', 105000, 1500, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('259ajno7csomybyk3ss', 'ilqelkotb7qmybyk3m8', NULL, 'xyaa58l9gsmybyk3ry', 24000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('3aw19tl86ymmybyk3og', 'frh36ts2qifmybyk3lr', NULL, 'lxodlazm24lmybyk3n9', 8000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('60vaepcc8wkmybyk3o7', 'frh36ts2qifmybyk3lr', NULL, '55pyjjbt7fmybyk3mx', 12000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('98pamrxkoddmybyk3ny', 'frh36ts2qifmybyk3lr', NULL, 'db98j7e0jf9mybyk3mr', 40000, 5000, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('cl1qwc5v54umybyk3sg', 'ilqelkotb7qmybyk3m8', NULL, 'v8x5ltmyv8mybyk3rk', 120000, 5000, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('gj3955lz26mybyk3ob', 'frh36ts2qifmybyk3lr', NULL, '7bvjpnpe3eumybyk3n4', 35000, 1500, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('hdx8csyikrumybyk3ta', 'ilqelkotb7qmybyk3m8', NULL, '3qb2020i78bmybyk3sd', 12000, 250, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('lhubl8oeb2lmybyk3ot', 'frh36ts2qifmybyk3lr', NULL, '7jz1bxzxmxgmybyk3no', 9000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('mk0cdan0oimybyk3sy', 'ilqelkotb7qmybyk3m8', NULL, '9s1u8l9k4n9mybyk3s2', 66000, 700, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('pjtp8i4y2qmybyk3oy', 'frh36ts2qifmybyk3lr', NULL, 'zayayqjhrzomybyk3ns', 4000, 250, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('rlcsl4ea49smybyk3t6', 'ilqelkotb7qmybyk3m8', NULL, '2h7611rx9temybyk3s9', 27000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('tu64n1vscnqmybyk3sk', 'ilqelkotb7qmybyk3m8', NULL, '2kd6eagmpxmybyk3ro', 36000, 0, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('virq04ivmcmybyk3ok', 'frh36ts2qifmybyk3lr', NULL, 'zuiffvtloabmybyk3ne', 22000, 700, 0, NULL, NULL);
INSERT INTO cost_lines (id, project_id, period_id, cost_code_id, posted_cost, accruals, sub_recon, notes, variation_id) VALUES ('xpas9nl0g7mmybyk3t2', 'ilqelkotb7qmybyk3m8', NULL, 'fa1crvylegbmybyk3s5', 90000, 0, 0, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('2xh6feuxzcjmybyk3tr', 'ilqelkotb7qmybyk3m8', '2h7611rx9temybyk3s9', 'S D1', NULL, 'Placed', NULL, NULL, NULL, 18000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('45ypvx3837mmybyk3pd', 'frh36ts2qifmybyk3lr', 'zuiffvtloabmybyk3ne', 'S U1', NULL, 'Placed', NULL, NULL, NULL, 15000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('5gge9daz2lmmybyk3tv', 'ilqelkotb7qmybyk3m8', 'fa1crvylegbmybyk3s5', 'S P1', NULL, 'Placed', NULL, NULL, NULL, 33000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('7y0iv011rbjmybyk3pm', 'frh36ts2qifmybyk3lr', '67r2is568nmybyk3nj', 'S P1', NULL, 'Placed', NULL, NULL, NULL, 11000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('87udsnpzkywmybyk3tj', 'ilqelkotb7qmybyk3m8', 'll5p9en2dymybyk3ru', 'S R1', NULL, 'Placed', NULL, NULL, NULL, 75000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('9j97uvrdz6fmybyk3tn', 'ilqelkotb7qmybyk3m8', '9s1u8l9k4n9mybyk3s2', 'S U1', NULL, 'Placed', NULL, NULL, NULL, 45000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('g05s0s59z6mybyk3p3', 'frh36ts2qifmybyk3lr', 'db98j7e0jf9mybyk3mr', 'S F1', NULL, 'Placed', NULL, NULL, NULL, 30000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('t81mbmnr4snmybyk3p8', 'frh36ts2qifmybyk3lr', '7bvjpnpe3eumybyk3n4', 'S R1', NULL, 'Placed', NULL, NULL, NULL, 25000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('vmbj3tglwuemybyk3te', 'ilqelkotb7qmybyk3m8', 'v8x5ltmyv8mybyk3rk', 'S F1', NULL, 'Placed', NULL, NULL, NULL, 90000, NULL, NULL);
INSERT INTO committed_lines (id, project_id, cost_code_id, supplier, description, status, quantity, unit, unit_rate, total, notes, variation_id) VALUES ('x5myv6fhx4jmybyk3ph', 'frh36ts2qifmybyk3lr', '7jz1bxzxmxgmybyk3no', 'S D1', NULL, 'Placed', NULL, NULL, NULL, 6000, NULL, NULL);
INSERT INTO forecast_lines (id, project_id, cost_code_id, parent_id, sort_order, supplier, status, factor, quantity, unit, rate, total, comment, variation_id) VALUES ('o6pzmot9ohcmybyk3u6', 'ilqelkotb7qmybyk3m8', '3qb2020i78bmybyk3sd', NULL, 2, 'Fd', 'Estimate', NULL, NULL, NULL, 3000, 3000, NULL, NULL);
INSERT INTO forecast_lines (id, project_id, cost_code_id, parent_id, sort_order, supplier, status, factor, quantity, unit, rate, total, comment, variation_id) VALUES ('ozylfhxx07dmybyk3py', 'frh36ts2qifmybyk3lr', 'zayayqjhrzomybyk3ns', NULL, 2, 'Fd', 'Estimate', NULL, NULL, NULL, 3000, 3000, NULL, NULL);
INSERT INTO forecast_lines (id, project_id, cost_code_id, parent_id, sort_order, supplier, status, factor, quantity, unit, rate, total, comment, variation_id) VALUES ('tvwbzk1gcvomybyk3ps', 'frh36ts2qifmybyk3lr', 'lxodlazm24lmybyk3n9', NULL, 1, 'Fc', 'Estimate', NULL, NULL, NULL, 7000, 7000, NULL, NULL);
INSERT INTO forecast_lines (id, project_id, cost_code_id, parent_id, sort_order, supplier, status, factor, quantity, unit, rate, total, comment, variation_id) VALUES ('wq608p567r7mybyk3u0', 'ilqelkotb7qmybyk3m8', 'xyaa58l9gsmybyk3ry', NULL, 1, 'Fc', 'Estimate', NULL, NULL, NULL, 21000, 21000, NULL, NULL);
INSERT INTO cashflow_bands (id, project_id, trade_name, start_date, finish_date, s_curve_shape) VALUES ('e8x96lnvmvdmybyk3qj', 'frh36ts2qifmybyk3lr', 'Frame', '2026-01-01', '2026-09-30', 2);
INSERT INTO cashflow_bands (id, project_id, trade_name, start_date, finish_date, s_curve_shape) VALUES ('q78figmiadmybyk3ur', 'ilqelkotb7qmybyk3m8', 'Roof', '2026-03-01', '2026-12-31', 3);
INSERT INTO cashflow_bands (id, project_id, trade_name, start_date, finish_date, s_curve_shape) VALUES ('theumraqmgmybyk3uo', 'ilqelkotb7qmybyk3m8', 'Frame', '2026-01-01', '2026-09-30', 2);
INSERT INTO cashflow_bands (id, project_id, trade_name, start_date, finish_date, s_curve_shape) VALUES ('w3rpumv167mybyk3qm', 'frh36ts2qifmybyk3lr', 'Roof', '2026-03-01', '2026-12-31', 3);
INSERT INTO cashflow_month_overrides (id, project_id, trade_name, month, amount) VALUES ('hgypz10fy8vmybyk3qq', 'frh36ts2qifmybyk3lr', 'Roof', '2026-05', 12345);
INSERT INTO cashflow_month_overrides (id, project_id, trade_name, month, amount) VALUES ('ozkhhv18dmmybyk3uv', 'ilqelkotb7qmybyk3m8', 'Roof', '2026-05', 12345);
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('1q99u90p2hdmybyk3lw', 'frh36ts2qifmybyk3lr', 'Site Management', 'A.02', 'Site Manager / General Foreman', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 1, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('4q676ky1t0tmybyk3me', 'ilqelkotb7qmybyk3m8', 'Site Management', 'A.03', 'Contractor''s Quantity Surveyor', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 2, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('6zu5britaybmybyk3lx', 'frh36ts2qifmybyk3lr', 'Site Management', 'A.03', 'Contractor''s Quantity Surveyor', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 2, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('7oka9kfp23mybyk3lw', 'frh36ts2qifmybyk3lr', 'Site Management', 'A.01', 'Contracts Manager / Project Director', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 0, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('99j2guzoffmybyk3m0', 'frh36ts2qifmybyk3lr', 'Temporary Works', 'A.14', 'Temporary Works Design & Execution', 0, 0, 0, 1, 'nr', 0, 100, 1, 52, 8, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('cdnjr8h7qovmybyk3mh', 'ilqelkotb7qmybyk3m8', 'Temporary Works', 'A.14', 'Temporary Works Design & Execution', 0, 0, 0, 1, 'nr', 0, 100, 1, 52, 8, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('cglq1fotv25mybyk3m1', 'frh36ts2qifmybyk3lr', 'Bond & Insurance', 'A.19', 'Contractor All Risks Insurance', 0, 0, 0, 1, 'nr', 0, 100, 1, 52, 9, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('eai5w26wl8nmybyk3mg', 'ilqelkotb7qmybyk3m8', 'Welfare & Offices', 'A.08', 'Welfare Facilities', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 6, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('fd5peet9iltmybyk3lz', 'frh36ts2qifmybyk3lr', 'Welfare & Offices', 'A.08', 'Welfare Facilities', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 6, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('honmgvcguzkmybyk3lx', 'frh36ts2qifmybyk3lr', 'Site Management', 'A.04', 'Site Engineer & Setting Out', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 3, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('iwvgert8sxpmybyk3ly', 'frh36ts2qifmybyk3lr', 'Site Management', 'A.05', 'Safety Officer / PSCS', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 4, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('jqozr0mic3mybyk3mf', 'ilqelkotb7qmybyk3m8', 'Welfare & Offices', 'A.07', 'Site Office Units & Furniture', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 5, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('kid79oax6ermybyk3md', 'ilqelkotb7qmybyk3m8', 'Site Management', 'A.02', 'Site Manager / General Foreman', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 1, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('lpfuxzlta9hmybyk3mg', 'ilqelkotb7qmybyk3m8', 'Plant & Equipment', 'A.11', 'Plant & Equipment - General', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 7, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('m4cw4t3ht5gmybyk3mh', 'ilqelkotb7qmybyk3m8', 'Bond & Insurance', 'A.19', 'Contractor All Risks Insurance', 0, 0, 0, 1, 'nr', 0, 100, 1, 52, 9, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('m7tq602n5pmybyk3m0', 'frh36ts2qifmybyk3lr', 'Plant & Equipment', 'A.11', 'Plant & Equipment - General', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 7, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('mhr66khxfpmybyk3mc', 'ilqelkotb7qmybyk3m8', 'Site Management', 'A.01', 'Contracts Manager / Project Director', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 0, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('r64xm6wcgommybyk3ly', 'frh36ts2qifmybyk3lr', 'Welfare & Offices', 'A.07', 'Site Office Units & Furniture', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 5, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('xv5w4x2vxo9mybyk3me', 'ilqelkotb7qmybyk3m8', 'Site Management', 'A.04', 'Site Engineer & Setting Out', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 3, NULL, 'Construction', 'total');
INSERT INTO prelim_items (id, project_id, section, cost_code, description, budget, ctd, committed, qty, unit, rate, utilisation_pct, start_week, finish_week, sort_order, notes, stage, lump_basis) VALUES ('yn253ca4gaemybyk3mf', 'ilqelkotb7qmybyk3m8', 'Site Management', 'A.05', 'Safety Officer / PSCS', 0, 0, 0, 1, 'Weeks', 0, 100, 1, 52, 4, NULL, 'Construction', 'total');
INSERT INTO value_periods (id, project_id, period_id, cumul_claimed, cumul_certified, front_loading, unapproved_claims, other_adjustments, revenue_received, total_paid, risk_value, opportunity_value, app_ref) VALUES ('gokay5pgqenmybyk3m1', 'frh36ts2qifmybyk3lr', 'sdl2na1jvjmybyk3ls', 0, 0, 0, 0, 0, 0, 0, 0, 0, NULL);
INSERT INTO value_periods (id, project_id, period_id, cumul_claimed, cumul_certified, front_loading, unapproved_claims, other_adjustments, revenue_received, total_paid, risk_value, opportunity_value, app_ref) VALUES ('k5rfq3lhfsjmybyk3mi', 'ilqelkotb7qmybyk3m8', 'z6mytc8gwxmybyk3m9', 0, 0, 0, 0, 0, 0, 0, 0, 0, NULL);
