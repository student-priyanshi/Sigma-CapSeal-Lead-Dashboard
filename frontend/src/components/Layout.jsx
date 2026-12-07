import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Database,
  FileSpreadsheet,
  Globe2,
  LogOut,
  Menu,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiClient } from '../api/client.js';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: BarChart3, end: true },
  { section: 'Country Dashboards' },
  { to: '/country/USA', label: 'USA', icon: Globe2 },
  { to: '/country/Vietnam', label: 'Vietnam', icon: Globe2 },
  { to: '/country/Philippines', label: 'Philippines', icon: Globe2 },
  { section: 'Pipeline & Operations' },
  { to: '/leads', label: 'Leads', icon: Users },
  { to: '/follow-ups', label: 'Follow-ups', icon: CalendarClock },
  {
    to: '/opportunities-blockers',
    label: 'Opportunities & Blockers',
    icon: AlertTriangle,
  },
  { to: '/reports', label: 'Reports (Mon & Thu)', icon: FileSpreadsheet },
];

function BrandLockup({ variant = 'sidebar' }) {
  const isSidebar = variant === 'sidebar';

  return (
    <div className={`w-full bg-white ${isSidebar ? 'px-2 pt-4 pb-3' : 'px-5 pt-7 pb-5'}`}>
      <div
        className={`mx-auto flex w-full items-center justify-center ${
          isSidebar ? 'gap-2' : 'gap-3'
        }`}
      >
        <img
          src="/edwpl-logo.png"
          alt="Electronics Devices Worldwide Pvt. Ltd."
          className={`shrink-0 object-contain ${
            isSidebar ? 'h-[70px] w-[66px]' : 'h-[92px] w-[86px]'
          }`}
        />

        <span
          aria-hidden="true"
          className={`shrink-0 bg-slate-300 ${
            isSidebar ? 'h-[62px] w-px' : 'h-[82px] w-px'
          }`}
        />

        <img
          src="/sigma-capsealing-logo.png"
          alt="Sigma CapSealing — Induction Cap Sealing Solutions"
          className={`shrink-0 object-contain ${
            isSidebar ? 'h-[62px] w-[142px]' : 'h-[82px] w-[210px]'
          }`}
        />
      </div>

      <p
        className={`text-center font-semibold uppercase text-slate-500 ${
          isSidebar
            ? 'mt-3 text-[9px] tracking-[0.16em]'
            : 'mt-4 text-[10px] tracking-[0.2em]'
        }`}
      >
        Trade Show Lead Dashboard
      </p>

      <div
        aria-hidden="true"
        className={`mx-auto mt-3 h-[3px] rounded-full bg-red-700 ${
          isSidebar ? 'w-16' : 'w-20'
        }`}
      />
    </div>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [demoStatus, setDemoStatus] = useState({
    hasDemoData: false,
    demoLeadCount: 0,
  });
  const [demoBusy, setDemoBusy] = useState(false);
  const location = useLocation();

  const refreshDemoStatus = async () => {
    try {
      const res = await apiClient.get('/demo/status');
      setDemoStatus(res.data);
    } catch {
      // Ignore transient errors.
    }
  };

  useEffect(() => {
    refreshDemoStatus();
  }, [location.pathname]);

  const handleSeedDemo = async () => {
    setDemoBusy(true);
    try {
      await apiClient.post('/demo/seed');
      await refreshDemoStatus();
      window.dispatchEvent(new CustomEvent('sigma:data-changed'));
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      await apiClient.post('/demo/clear');
      await refreshDemoStatus();
      window.dispatchEvent(new CustomEvent('sigma:data-changed'));
    } finally {
      setDemoBusy(false);
    }
  };

  const renderNav = (onNavigate) => (
    <div className="flex h-full flex-col">
      {/* Company brand lockup */}
      <div className="border-b border-slate-200 bg-white">
        <BrandLockup variant="sidebar" />
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item, idx) => {
          if (item.section) {
            return (
              <p
                key={`sec-${idx}`}
                className="px-3 pb-1.5 pt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-400"
              >
                {item.section}
              </p>
            );
          }

          const Icon = item.icon;

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-slate-200 hover:bg-navy-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Signed-in user */}
      <div className="border-t border-navy-800 bg-navy-950/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">
              {user?.full_name}
            </p>
            <p className="truncate text-xs capitalize text-slate-400">
              {user?.role} • {user?.email}
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-slate-300 hover:bg-navy-800 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 z-30 hidden w-64 flex-col bg-navy-900 lg:flex">
        {renderNav(() => {})}
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 cursor-default bg-slate-900/60"
            onClick={() => setSidebarOpen(false)}
          />

          <aside className="relative z-50 flex w-64 max-w-xs flex-col bg-navy-900 shadow-2xl">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 z-10 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
            {renderNav(() => setSidebarOpen(false))}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="-ml-2 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div>
              <h1 className="text-sm font-semibold text-slate-900 sm:text-base">
                Trade Show Lead Generation Dashboard
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                Electronics Devices Worldwide Pvt. Ltd. — Sigma CapSealing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {demoStatus.hasDemoData ? (
              <button
                type="button"
                disabled={demoBusy}
                onClick={handleClearDemo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Demo Data ({demoStatus.demoLeadCount})
              </button>
            ) : (
              <button
                type="button"
                disabled={demoBusy}
                onClick={handleSeedDemo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
              >
                <Database className="h-3.5 w-3.5" />
                Load Demo Sample Data
              </button>
            )}
          </div>
        </header>

        {demoStatus.hasDemoData && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-6">
            <span>
              <strong>Demo Mode Active:</strong> Sample records labelled{' '}
              <span className="rounded bg-amber-100 px-1 font-mono">[DEMO]</span>{' '}
              are currently included in PostgreSQL metrics. Real saved leads remain separate.
            </span>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
