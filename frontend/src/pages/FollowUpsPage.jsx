import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { KpiCard } from '../components/KpiCard.jsx';
import { DemoBadge, PriorityBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { LeadDetailDrawer } from '../components/LeadDetailDrawer.jsx';
import { COUNTRIES, formatShortDate } from '../constants/leadConstants.js';

export function FollowUpsPage() {
  const [data, setData] = useState(null);
  const [leadsList, setLeadsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [countryFilter, setCountryFilter] = useState('All');
  const [activeSection, setActiveSection] = useState('all_pending');
  const [selectedLeadId, setSelectedLeadId] = useState(null);

  // Add follow-up form
  const [showAdd, setShowAdd] = useState(false);
  const [newLeadId, setNewLeadId] = useState('');
  const [newAction, setNewAction] = useState('');
  const [newDueDate, setNewDueDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newOwner, setNewOwner] = useState(() => {
    const u = JSON.parse(localStorage.getItem('sigma_user') || '{}');
    return u.full_name || '';
  });
  const [error, setError] = useState('');

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [fuRes, leadsRes] = await Promise.all([
        apiClient.get('/followups', { params: { country: countryFilter } }),
        apiClient.get('/leads', { params: { limit: 100 } }),
      ]);
      setData(fuRes.data);
      setLeadsList(leadsRes.data.leads);
      if (!newLeadId && leadsRes.data.leads.length > 0) {
        setNewLeadId(String(leadsRes.data.leads[0].id));
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load follow-ups.');
    } finally {
      setLoading(false);
    }
  }, [countryFilter]);

  useEffect(() => {
    loadFollowUps();
    const handler = () => loadFollowUps();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadFollowUps]);

  const handleMarkComplete = async (id) => {
    try {
      await apiClient.put(`/followups/${id}`, { status: 'Completed' });
      loadFollowUps();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to complete follow-up.');
    }
  };

  const handleReschedule = async (id, dueDate) => {
    try {
      await apiClient.put(`/followups/${id}`, { due_date: dueDate, status: 'Pending' });
      loadFollowUps();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to reschedule follow-up.');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newLeadId || !newAction.trim() || !newDueDate) return;
    try {
      await apiClient.post('/followups', {
        lead_id: Number(newLeadId),
        next_action: newAction,
        due_date: newDueDate,
        owner_name: newOwner,
      });
      setNewAction('');
      setShowAdd(false);
      loadFollowUps();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create follow-up.');
    }
  };

  if (loading && !data) {
    return <div className="p-8 text-sm text-slate-500">Loading follow-ups...</div>;
  }

  const summary = data?.summary || {
    todayCount: 0,
    upcomingCount: 0,
    overdueCount: 0,
    pendingTotal: 0,
    completedCount: 0,
  };

  const getActiveRows = () => {
    if (!data) return [];
    if (activeSection === 'overdue') return data.overdue;
    if (activeSection === 'today') return data.today;
    if (activeSection === 'upcoming') return data.upcoming;
    if (activeSection === 'completed') return data.completed;
    return [...data.overdue, ...data.today, ...data.upcoming];
  };

  const rows = getActiveRows();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Follow-up Management</h2>
          <p className="text-sm text-slate-500">
            Track today&apos;s, upcoming, and overdue outreach follow-ups with highlighted urgent actions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="All">All Countries</option>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800"
          >
            <Plus className="w-3.5 h-3.5" />
            New Follow-up
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleCreate} className="card-surface p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Schedule Follow-up Task
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              required
              value={newLeadId}
              onChange={(e) => setNewLeadId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select Lead...</option>
              {leadsList.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.company_name} ({l.contact_person})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Next action..."
              value={newAction}
              onChange={(e) => setNewAction(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="date"
              required
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Lead owner"
              value={newOwner}
              onChange={(e) => setNewOwner(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg"
            >
              Save Follow-up
            </button>
          </div>
        </form>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Overdue Follow-ups"
          value={summary.overdueCount}
          subtitle="Requires immediate outreach"
          icon={AlertCircle}
          accent="rose"
          alert={summary.overdueCount > 0}
        />
        <KpiCard
          title="Today's Follow-ups"
          value={summary.todayCount}
          subtitle="Due today"
          icon={Clock}
          accent="amber"
        />
        <KpiCard
          title="Upcoming Follow-ups"
          value={summary.upcomingCount}
          subtitle="Scheduled future tasks"
          icon={CalendarClock}
          accent="sky"
        />
        <KpiCard
          title="Pending Actions Total"
          value={summary.pendingTotal}
          subtitle={`${summary.completedCount} completed`}
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all_pending', label: `Pending Actions (${summary.pendingTotal})` },
          { id: 'overdue', label: `Overdue (${summary.overdueCount})`, danger: true },
          { id: 'today', label: `Today (${summary.todayCount})` },
          { id: 'upcoming', label: `Upcoming (${summary.upcomingCount})` },
          { id: 'completed', label: `Completed (${summary.completedCount})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveSection(t.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              activeSection === t.id
                ? t.danger
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-navy-900 text-white border-navy-900'
                : t.danger && summary.overdueCount > 0
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Follow-up Table */}
      <div className="card-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Company / Lead</th>
                <th className="px-4 py-3 text-left">Country</th>
                <th className="px-4 py-3 text-left">Next Action</th>
                <th className="px-4 py-3 text-left">Lead Owner</th>
                <th className="px-4 py-3 text-left">Due Date</th>
                <th className="px-4 py-3 text-left">Priority</th>
                <th className="px-4 py-3 text-left">Lead Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No follow-up tasks in this view.
                  </td>
                </tr>
              ) : (
                rows.map((f) => (
                  <tr
                    key={f.id}
                    className={
                      f.is_overdue
                        ? 'bg-rose-50/70 hover:bg-rose-50'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedLeadId(f.lead_id)}
                        className="text-left font-semibold text-slate-900 hover:text-navy-700 hover:underline flex items-center gap-1.5"
                      >
                        <span>{f.company_name}</span>
                        {f.is_demo && <DemoBadge />}
                      </button>
                      <div className="text-xs text-slate-500">{f.contact_person}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{f.country_name}</td>
                    <td className="px-4 py-3 text-slate-800 max-w-xs">
                      {f.next_action}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{f.owner_name || '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <input
                          type="date"
                          value={formatShortDate(f.due_date)}
                          disabled={f.status === 'Completed'}
                          onChange={(e) => handleReschedule(f.id, e.target.value)}
                          className={`px-2 py-1 text-xs border rounded ${
                            f.is_overdue
                              ? 'border-rose-400 bg-white text-rose-700 font-semibold'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        />
                        {f.is_overdue && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-rose-600 text-white">
                            Overdue
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={f.priority} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={f.lead_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {f.status !== 'Completed' ? (
                        <button
                          type="button"
                          onClick={() => handleMarkComplete(f.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Complete
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700">
                          Done
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LeadDetailDrawer
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={loadFollowUps}
      />
    </div>
  );
}
