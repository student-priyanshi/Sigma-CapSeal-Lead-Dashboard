import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertOctagon,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Sparkles,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { COUNTRIES, formatShortDate } from '../constants/leadConstants.js';
import { KpiCard } from '../components/KpiCard.jsx';
import { DemoBadge, PriorityBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { LeadFormModal } from '../components/LeadFormModal.jsx';
import { LeadDetailDrawer } from '../components/LeadDetailDrawer.jsx';

export function CountryDashboardPage() {
  const { countryName = 'USA' } = useParams();
  const { isAdmin, canManageLeads } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editingTargets, setEditingTargets] = useState(false);
  const [targetForm, setTargetForm] = useState({});
  const [savingTargets, setSavingTargets] = useState(false);

  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState(null);

  const loadCountry = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/countries/${encodeURIComponent(countryName)}`);
      setData(res.data);
      const c = res.data.country;
      setTargetForm({
        trade_show_name: c.trade_show_name || '',
        target_companies: c.target_companies || 0,
        target_decision_makers: c.target_decision_makers || 0,
        target_leads: c.target_leads || 0,
        target_qualified_leads: c.target_qualified_leads || 0,
        target_meetings: c.target_meetings || 0,
        notes: c.notes || '',
      });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load country dashboard.');
    } finally {
      setLoading(false);
    }
  }, [countryName]);

  useEffect(() => {
    loadCountry();
    const handler = () => loadCountry();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadCountry]);

  const handleSaveTargets = async (e) => {
    e.preventDefault();
    if (!data?.country) return;
    setSavingTargets(true);
    try {
      await apiClient.put(`/countries/${data.country.id}/targets`, targetForm);
      setEditingTargets(false);
      await loadCountry();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update targets.');
    } finally {
      setSavingTargets(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-8 text-sm text-slate-500">
        Loading {countryName} trade show metrics...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  const {
    country,
    metrics,
    companies,
    leads,
    blockers,
    pendingFollowUps,
    statusDistribution,
  } = data;

  return (
    <div className="space-y-6">
      {/* Top Country Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            {COUNTRIES.map((c) => (
              <Link
                key={c}
                to={`/country/${c}`}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  c.toLowerCase() === country.name.toLowerCase()
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c}
              </Link>
            ))}
          </div>
          <h2 className="mt-3 text-xl font-bold text-slate-900">
            {country.name} Trade Show Dashboard
          </h2>
          <p className="text-sm text-slate-500">
            {country.trade_show_name || 'Regional Outreach & Lead Pipeline'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAdmin && (
          <button
            type="button"
            onClick={() => setEditingTargets((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {editingTargets ? 'Close Targets' : 'Edit Targets'}
          </button>
          )}
          {canManageLeads && (
          <button
            type="button"
            onClick={() => setLeadModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add {country.name} Lead
          </button>
          )}
        </div>
      </div>

      {isAdmin && editingTargets && (
        <form
          onSubmit={handleSaveTargets}
          className="card-surface p-5 space-y-4 border-navy-700/30"
        >
          <h3 className="text-sm font-semibold text-slate-900">
            Update {country.name} Campaign Targets
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Trade Show / Event Name
              </label>
              <input
                type="text"
                value={targetForm.trade_show_name}
                onChange={(e) =>
                  setTargetForm((p) => ({ ...p, trade_show_name: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Companies
              </label>
              <input
                type="number"
                min="0"
                value={targetForm.target_companies}
                onChange={(e) =>
                  setTargetForm((p) => ({ ...p, target_companies: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Decision-Makers
              </label>
              <input
                type="number"
                min="0"
                value={targetForm.target_decision_makers}
                onChange={(e) =>
                  setTargetForm((p) => ({
                    ...p,
                    target_decision_makers: e.target.value,
                  }))
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Leads
              </label>
              <input
                type="number"
                min="0"
                value={targetForm.target_leads}
                onChange={(e) =>
                  setTargetForm((p) => ({ ...p, target_leads: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Target Meetings
              </label>
              <input
                type="number"
                min="0"
                value={targetForm.target_meetings}
                onChange={(e) =>
                  setTargetForm((p) => ({ ...p, target_meetings: e.target.value }))
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingTargets(false)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTargets}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
            >
              {savingTargets ? 'Saving...' : 'Save Targets'}
            </button>
          </div>
        </form>
      )}

      {/* 9 Required Country Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard
          title="Target Companies"
          value={metrics.targetCompanies}
          subtitle={`${metrics.trackedCompanies} tracked company account(s)`}
          icon={Building2}
          accent="navy"
        />
        <KpiCard
          title="Decision-Makers"
          value={metrics.decisionMakers}
          subtitle={`Target: ${metrics.targetDecisionMakers} decision-makers`}
          icon={UserCheck}
          accent="sky"
        />
        <KpiCard
          title="Total Leads"
          value={metrics.totalLeads}
          subtitle={`Target: ${country.target_leads} leads`}
          icon={Users}
          accent="navy"
        />
        <KpiCard
          title="New Leads This Week"
          value={metrics.newLeadsThisWeek}
          subtitle="Added in the past 7 days"
          icon={Sparkles}
          accent="sky"
        />
        <KpiCard
          title="Qualified Leads"
          value={metrics.qualifiedLeads}
          subtitle="Separate from Total Leads"
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          title="Meetings Booked"
          value={metrics.meetingsBooked}
          subtitle={`Target: ${country.target_meetings} meetings`}
          icon={CalendarCheck2}
          accent="violet"
        />
        <KpiCard
          title="Pending Follow-ups"
          value={metrics.pendingFollowUps}
          subtitle={
            metrics.overdueFollowUps > 0
              ? `${metrics.overdueFollowUps} overdue`
              : 'On track'
          }
          icon={Clock}
          accent={metrics.overdueFollowUps > 0 ? 'rose' : 'amber'}
          alert={metrics.overdueFollowUps > 0}
        />
        <KpiCard
          title="Blockers"
          value={metrics.blockersCount}
          subtitle="No response / wrong contact / other"
          icon={AlertOctagon}
          accent={metrics.blockersCount > 0 ? 'rose' : 'navy'}
          alert={metrics.blockersCount > 0}
        />
        <KpiCard
          title="Target Achievement %"
          value={`${metrics.targetAchievementPct}%`}
          subtitle={`${metrics.totalLeads} / ${country.target_leads} leads`}
          icon={Target}
          accent="emerald"
        />
      </div>

      {/* Status Chart & Blockers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            {country.name} Lead Pipeline by Status
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={55} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Leads" fill="#0B1E3B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Active Blockers in {country.name} ({blockers.length})
            </h3>
            <Link
              to="/opportunities-blockers"
              className="text-xs font-medium text-navy-800 hover:underline"
            >
              View all blockers →
            </Link>
          </div>
          {blockers.length === 0 ? (
            <p className="text-sm text-slate-500 my-auto text-center py-6">
              No active blockers flagged for {country.name}.
            </p>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-64">
              {blockers.map((b) => (
                <div
                  key={b.id}
                  onClick={() => setSelectedLeadId(b.id)}
                  className="p-3 rounded-lg border border-rose-200 bg-rose-50/40 cursor-pointer hover:bg-rose-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {b.company_name}
                    </span>
                    <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                      {b.blocker_type.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {b.contact_person} • {b.blocker_notes || 'Action needed to unblock.'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Country Leads Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {country.name} Leads ({leads.length}) & Target Companies ({companies.length})
          </h3>
          <Link
            to={`/leads?country=${country.name}`}
            className="text-xs font-medium text-navy-800 hover:underline"
          >
            Open in Lead Management →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Company</th>
                <th className="px-4 py-3 text-left">Contact / Decision Maker</th>
                <th className="px-4 py-3 text-left">Product Requirement</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Priority</th>
                <th className="px-4 py-3 text-left">Owner</th>
                <th className="px-4 py-3 text-left">Next Follow-up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No leads recorded for {country.name} yet.
                  </td>
                </tr>
              ) : (
                leads.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setSelectedLeadId(l.id)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{l.company_name}</span>
                        {l.is_demo && <DemoBadge />}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{l.contact_person}</div>
                      <div className="text-xs text-slate-500">{l.designation}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                      {l.product_requirement || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={l.lead_status} />
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={l.priority} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{l.assigned_owner || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatShortDate(l.next_follow_up_date)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Follow-ups Preview */}
      {pendingFollowUps.length > 0 && (
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Pending Follow-ups in {country.name} ({pendingFollowUps.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingFollowUps.map((f) => (
              <div
                key={f.id}
                className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">
                    {f.company_name} — {f.contact_person}
                  </p>
                  <p className="text-xs text-slate-600 truncate">{f.next_action}</p>
                </div>
                <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                  Due {formatShortDate(f.due_date)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <LeadFormModal
        open={leadModalOpen}
        defaultCountry={country.name}
        onClose={() => setLeadModalOpen(false)}
        onSaved={loadCountry}
      />

      <LeadDetailDrawer
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={loadCountry}
      />
    </div>
  );
}