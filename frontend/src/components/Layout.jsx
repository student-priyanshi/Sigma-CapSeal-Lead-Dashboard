import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';

import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  FileSpreadsheet,
  Globe2,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCog,
  Users,
  X,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';

const COUNTRY_ITEMS = [
  { to: '/country/USA', label: 'USA', icon: Globe2 },
  { to: '/country/Vietnam', label: 'Vietnam', icon: Globe2 },
  { to: '/country/Philippines', label: 'Philippines', icon: Globe2 },
];

// Admin sees the whole company.
const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Admin Dashboard', icon: BarChart3, end: true },
  { to: '/admin/salespersons', label: 'Salespersons', icon: UserCog },

  { section: 'Country Dashboards' },
  ...COUNTRY_ITEMS,

  { section: 'Pipeline & Operations' },
  { to: '/leads', label: 'All Leads', icon: Users },
  { to: '/follow-ups', label: 'All Follow-ups', icon: CalendarClock },
  {
    to: '/opportunities-blockers',
    label: 'Opportunities & Blockers',
    icon: AlertTriangle,
  },
  { to: '/reports', label: 'Reports (Mon & Thu)', icon: FileSpreadsheet },
];

// Salesperson sees only own work.
const SALES_NAV_ITEMS = [
  { to: '/sales', label: 'My Dashboard', icon: LayoutDashboard, end: true },

  { section: 'My Country Pipeline' },
  ...COUNTRY_ITEMS,

  { section: 'My Work' },
  { to: '/leads', label: 'My Leads', icon: Users },
  { to: '/follow-ups', label: 'My Follow-ups', icon: CalendarClock },
  {
    to: '/opportunities-blockers',
    label: 'Opportunities & Blockers',
    icon: AlertTriangle,
  },
  { to: '/reports', label: 'My Reports (Mon & Thu)', icon: FileSpreadsheet },
];

function BrandLockup() {
  return (
    <div className="w-full bg-white px-2 pb-3 pt-4">
      <div className="mx-auto flex w-full items-center justify-center gap-2">

        <img
          src="/edwpl-logo.png"
          alt="Electronics Devices Worldwide Pvt. Ltd."
          className="h-[70px] w-[66px] shrink-0 object-contain"
        />

        <span
          aria-hidden="true"
          className="h-[62px] w-px shrink-0 bg-slate-300"
        />

        <img
          src="/sigma-capsealing-logo.png"
          alt="Sigma CapSealing"
          className="h-[62px] w-[142px] shrink-0 object-contain"
        />

      </div>

      <p className="mt-3 text-center text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-500">
        Trade Show Lead Dashboard
      </p>

      <div className="mx-auto mt-3 h-[3px] w-16 rounded-full bg-red-700" />
    </div>
  );
}

export function Layout() {
  const { user, logout, isAdmin } = useAuth();
  const NAV_ITEMS = isAdmin ? ADMIN_NAV_ITEMS : SALES_NAV_ITEMS;

  const [sidebarOpen, setSidebarOpen] = useState(false);

  const renderNav = (onNavigate) => (
    <div className="flex h-full flex-col">

      {/* Company branding */}
      <div className="border-b border-slate-200 bg-white">
        <BrandLockup />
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

              <span className="truncate">
                {item.label}
              </span>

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

            <p className="truncate text-xs text-slate-400">
              {isAdmin ? 'Admin' : 'Salesperson'} • {user?.email}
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

      {/* Mobile sidebar */}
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

        </header>

        {/* Dashboard pages */}
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>

      </div>
    </div>
  );
}