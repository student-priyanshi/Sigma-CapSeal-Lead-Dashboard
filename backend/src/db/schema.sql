-- Electronics Devices Worldwide Pvt. Ltd. - Sigma CapSeal
-- Trade Show Lead Generation Dashboard PostgreSQL Schema

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'sales' CHECK (role IN ('admin', 'manager', 'sales')),
  can_manage_leads BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS countries (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  code VARCHAR(10) NOT NULL UNIQUE,
  trade_show_name VARCHAR(160) NOT NULL DEFAULT '',
  target_companies INTEGER NOT NULL DEFAULT 0,
  target_decision_makers INTEGER NOT NULL DEFAULT 0,
  target_leads INTEGER NOT NULL DEFAULT 0,
  target_qualified_leads INTEGER NOT NULL DEFAULT 0,
  target_meetings INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS companies (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  website VARCHAR(255) NOT NULL DEFAULT '',
  country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE RESTRICT,
  industry VARCHAR(120) NOT NULL DEFAULT '',
  target_status VARCHAR(40) NOT NULL DEFAULT 'Target' CHECK (target_status IN ('Target', 'In Outreach', 'Engaged', 'Blocked')),
  decision_maker_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (name, country_id)
);

CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  company_name VARCHAR(200) NOT NULL,
  website VARCHAR(255) NOT NULL DEFAULT '',
  country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE RESTRICT,
  contact_person VARCHAR(150) NOT NULL,
  designation VARCHAR(150) NOT NULL DEFAULT '',
  email VARCHAR(180) NOT NULL DEFAULT '',
  phone VARCHAR(60) NOT NULL DEFAULT '',
  product_requirement TEXT NOT NULL DEFAULT '',
  lead_source VARCHAR(100) NOT NULL DEFAULT '',
  outreach_date DATE,
  last_response TEXT NOT NULL DEFAULT '',
  last_response_date DATE,
  lead_status VARCHAR(40) NOT NULL DEFAULT 'New' CHECK (
    lead_status IN (
      'New',
      'Contacted',
      'Responded',
      'Interested',
      'Qualified',
      'Meeting Booked',
      'Won',
      'Not Interested',
      'Lost'
    )
  ),
  is_qualified BOOLEAN NOT NULL DEFAULT FALSE,
  is_decision_maker BOOLEAN NOT NULL DEFAULT TRUE,
  priority VARCHAR(20) NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High', 'Medium', 'Low')),
  assigned_owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_owner VARCHAR(120) NOT NULL DEFAULT '',
  next_action TEXT NOT NULL DEFAULT '',
  next_follow_up_date DATE,
  blocker_type VARCHAR(40) NOT NULL DEFAULT 'none' CHECK (
    blocker_type IN ('none', 'no_response', 'wrong_contact', 'other')
  ),
  blocker_notes TEXT NOT NULL DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outreach_activities (
  id SERIAL PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  activity_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  activity_type VARCHAR(50) NOT NULL CHECK (
    activity_type IN (
      'Email Sent',
      'WhatsApp',
      'Call',
      'Reply Received',
      'Meeting Discussion',
      'Follow-up'
    )
  ),
  description TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  owner_name VARCHAR(120) NOT NULL DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS meetings (
  id SERIAL PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE RESTRICT,
  title VARCHAR(200) NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Pending Confirmation' CHECK (
    status IN (
      'Pending Confirmation',
      'Confirmed',
      'Completed',
      'Rescheduled',
      'Cancelled'
    )
  ),
  meeting_mode VARCHAR(50) NOT NULL DEFAULT 'Trade Show Booth',
  location_or_link VARCHAR(255) NOT NULL DEFAULT '',
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  owner_name VARCHAR(120) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS follow_ups (
  id SERIAL PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  next_action TEXT NOT NULL,
  due_date DATE NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (
    status IN ('Pending', 'Completed', 'Cancelled')
  ),
  priority VARCHAR(20) NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High', 'Medium', 'Low')),
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  owner_name VARCHAR(120) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  completed_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS weekly_reports (
  id SERIAL PRIMARY KEY,
  report_date DATE NOT NULL,
  report_day VARCHAR(20) NOT NULL CHECK (report_day IN ('Monday', 'Thursday')),
  country_scope VARCHAR(40) NOT NULL DEFAULT 'All',
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  new_leads_added INTEGER NOT NULL DEFAULT 0,
  qualified_leads INTEGER NOT NULL DEFAULT 0,
  total_running_leads INTEGER NOT NULL DEFAULT 0,
  total_target_leads INTEGER NOT NULL DEFAULT 0,
  meetings_booked INTEGER NOT NULL DEFAULT 0,
  priority_opportunities JSONB NOT NULL DEFAULT '[]'::jsonb,
  blockers JSONB NOT NULL DEFAULT '[]'::jsonb,
  next_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  assigned_owner VARCHAR(120) NOT NULL DEFAULT '',
  due_date DATE,
  summary_notes TEXT NOT NULL DEFAULT '',
  generated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  -- 0 = company-wide report (Admin). Any other value = personal report of that salesperson.
  owner_id INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (report_date, country_scope, owner_id)
);

CREATE INDEX IF NOT EXISTS idx_leads_country ON leads(country_id);
CREATE INDEX IF NOT EXISTS idx_leads_assigned_owner ON leads(assigned_owner_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(lead_status);
CREATE INDEX IF NOT EXISTS idx_leads_priority ON leads(priority);
CREATE INDEX IF NOT EXISTS idx_leads_follow_up_date ON follow_ups(due_date);
CREATE INDEX IF NOT EXISTS idx_outreach_lead_id ON outreach_activities(lead_id);
CREATE INDEX IF NOT EXISTS idx_meetings_lead_id ON meetings(lead_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_lead_id ON follow_ups(lead_id);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_date ON weekly_reports(report_date DESC);