import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Percent,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { KpiCard } from '../components/KpiCard.jsx';
import { PriorityBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { LeadDetailDrawer } from '../components/LeadDetailDrawer.jsx';
import { formatShortDate } from '../constants/leadConstants.js';

const PIE_COLORS = ['#16A34A', '#0284C7', '#F59E0B', '#E11D48', '#94A3B8'];

function isQualifiedLead(l) {
  if (l.lead_status === 'Not Interested' || l.lead_status === 'Lost') return false;
  return Boolean(l.is_qualified) || l.lead_status === 'Qualified' || l.lead_status === 'Won';
}

/**
 * Salesperson Dashboard.
 *  - /sales                      : a salesperson sees ONLY their own data (server enforces it).
 *  - /admin/salespersons/:userId : an Admin looks at one salesperson's dashboard.
 */
export function SalespersonDashboardPage() {
  const { userId } = useParams();
  const { user, isAdmin } = useAuth();
  const viewingOther = Boolean(userId) && isAdmin;

  const [overview, setOverview] = useState(null);
  const [followUps, setFollowUps] = useState(null);
  const [meetings, setMeetings] = useState([]);
  const [leads, setLeads] = useState([]);
  const [leadTab, setLeadTab] = useState('qualified');
  const [detailLeadId, setDetailLeadId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    // Only an Admin may send owner_id. For a salesperson the server ignores / rejects it.
    const ownerParams = viewingOther ? { owner_id: userId } : {};
    try {
      const [ovRes, fuRes, mtRes, leadsRes] = await Promise.all([
        apiClient.get('/dashboard/overview', { params: ownerParams }),
        apiClient.get('/followups', { params: ownerParams }),
        apiClient.get('/meetings', { params: ownerParams }),
        apiClient.get('/leads', {
          params: { ...ownerParams, limit: 100, sortBy: 'updated_at', sortDir: 'desc' },
        }),
      ]);
      setOverview(ovRes.data);
      setFollowUps(fuRes.data);
      setMeetings(mtRes.data.meetings || []);
      setLeads(leadsRes.data.leads || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load the dashboard.');
    } finally {
      setLoading(false);
    }
  }, [viewingOther, userId]);

  useEffect(() => {
    loadAll();
    const handler = () => loadAll();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadAll]);

  if (loading && !overview) {
    return <div className="p-8 text-sm text-slate-500">Loading dashboard...</div>;
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  const { performance, kpis, weeklyPerformance, statusBreakdown, countryDistribution } =
    overview;
  const ownerName = viewingOther ? overview.owner?.full_name || 'Salesperson' : user?.full_name;

  const qualifiedNotWon = Math.max(0, performance.qualifiedLeads - performance.wonLeads);
  const outcomeData = [
    { name: 'Won', value: performance.wonLeads },
    { name: 'Qualified (open)', value: qualifiedNotWon },
    {
      name: 'Active / Unqualified',
      value: Math.max(
        0,
        performance.totalLeads -
          performance.wonLeads -
          qualifiedNotWon -
          performance.lostLeads -
          performance.notInterestedLeads
      ),
    },
    { name: 'Lost', value: performance.lostLeads },
    { name: 'Not Interested', value: performance.notInterestedLeads },
  ];

  const urgentFollowUps = followUps
    ? [...followUps.overdue, ...followUps.today, ...followUps.upcoming].slice(0, 8)
    : [];

  const nowIso = new Date().toISOString();
  const upcomingMeetings = meetings
    .filter((m) => m.status !== 'Cancelled' && m.status !== 'Completed')
    .filter((m) => String(m.scheduled_at) >= nowIso.slice(0, 10))
    .slice(0, 6);

  const tabLeads = {
    qualified: leads.filter(isQualifiedLead),
    won: leads.filter((l) => l.lead_status === 'Won'),
    lost: leads.filter((l) => l.lead_status === 'Lost'),
  }[leadTab];

  const tabs = [
    { key: 'qualified', label: 'Qualified', count: leads.filter(isQualifiedLead).length },
    { key: 'won', label: 'Won', count: leads.filter((l) => l.lead_status === 'Won').length },
    { key: 'lost', label: 'Lost', count: leads.filter((l) => l.lead_status === 'Lost').length },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {viewingOther && (
            <Link
              to="/admin/salespersons"
              className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-navy-800 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to all salespersons
            </Link>
          )}
          <h2 className="text-xl font-bold text-slate-900">
            {viewingOther ? `${ownerName} — Salesperson Dashboard` : 'My Sales Dashboard'}
          </h2>
          <p className="text-sm text-slate-500">
            {viewingOther
              ? 'Admin view of this salesperson’s assigned leads, follow-ups and meetings.'
              : `Welcome, ${ownerName}. You can see only your own leads (added by you or assigned by your Admin).`}
          </p>
        </div>
        {!viewingOther && (
          <div className="flex gap-2">
            <Link
              to="/leads"
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800"
            >
              My Leads
            </Link>
            <Link
              to="/follow-ups"
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              My Follow-ups
            </Link>
          </div>
        )}
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title={viewingOther ? 'Assigned Leads' : 'My Leads'}
          value={performance.totalLeads}
          subtitle={`${performance.activeLeads} still active`}
          icon={Users}
          accent="navy"
        />
        <KpiCard
          title="Qualified Leads"
          value={performance.qualifiedLeads}
          subtitle="Includes won deals"
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          title="Won Leads"
          value={performance.wonLeads}
          subtitle="Closed deals"
          icon={Trophy}
          accent="emerald"
        />
        <KpiCard
          title="Lost Leads"
          value={performance.lostLeads}
          subtitle={`${performance.notInterestedLeads} not interested`}
          icon={XCircle}
          accent="rose"
        />
        <KpiCard
          title="Conversion Rate"
          value={`${performance.conversionRate}%`}
          subtitle="Won ÷ total leads"
          icon={Percent}
          accent="sky"
        />
        <KpiCard
          title="Win Rate"
          value={`${performance.winRate}%`}
          subtitle="Won ÷ (Won + Lost)"
          icon={Percent}
          accent="violet"
        />
        <KpiCard
          title="Meetings Booked"
          value={performance.meetingsBooked}
          subtitle="Active scheduled meetings"
          icon={CalendarCheck2}
          accent="violet"
        />
        <KpiCard
          title="Pending Follow-ups"
          value={performance.pendingFollowUps}
          subtitle={
            performance.overdueFollowUps > 0
              ? `${performance.overdueFollowUps} overdue task(s)`
              : 'All on schedule'
          }
          icon={Clock}
          accent={performance.overdueFollowUps > 0 ? 'rose' : 'amber'}
          alert={performance.overdueFollowUps > 0}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900">Sales Performance (8 weeks)</h3>
          <p className="mb-4 text-xs text-slate-500">
            New leads, qualified leads and meetings booked per week
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="newLeads" name="New Leads" stroke="#0B1E3B" strokeWidth={2.5} />
                <Line type="monotone" dataKey="qualifiedLeads" name="Qualified" stroke="#059669" strokeWidth={2.5} />
                <Line type="monotone" dataKey="meetingsBooked" name="Meetings" stroke="#7C3AED" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900">Lead Outcomes</h3>
          <p className="mb-4 text-xs text-slate-500">
            Won, qualified, active, lost and not interested leads
          </p>
          <div className="h-72">
            {performance.totalLeads === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No leads assigned yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={outcomeData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={3}
                  >
                    {outcomeData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900">Pipeline by Status</h3>
          <p className="mb-4 text-xs text-slate-500">Number of leads in every stage</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={60} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Leads" fill="#0B1E3B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900">Leads by Country</h3>
          <p className="mb-4 text-xs text-slate-500">Total vs qualified leads in USA, Vietnam and Philippines</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={countryDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="country" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="totalLeads" name="Total Leads" fill="#0B1E3B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="qualifiedLeads" name="Qualified" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Follow-ups and meetings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {viewingOther ? 'Follow-ups' : 'My Follow-ups'}
            </h3>
            {followUps && (
              <span className="text-xs text-slate-500">
                {followUps.summary.overdueCount} overdue • {followUps.summary.todayCount} today •{' '}
                {followUps.summary.upcomingCount} upcoming
              </span>
            )}
          </div>
          {urgentFollowUps.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No pending follow-ups.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {urgentFollowUps.map((f) => (
                <li key={f.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setDetailLeadId(f.lead_id)}
                      className="text-sm font-medium text-slate-900 hover:underline text-left"
                    >
                      {f.company_name}
                    </button>
                    <p className="truncate text-xs text-slate-500">{f.next_action}</p>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium ${
                      f.is_overdue ? 'text-rose-600' : 'text-slate-600'
                    }`}
                  >
                    {f.is_overdue ? 'Overdue • ' : ''}
                    {formatShortDate(f.due_date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card-surface p-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            {viewingOther ? 'Upcoming Meetings' : 'My Upcoming Meetings'}
          </h3>
          {upcomingMeetings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No upcoming meetings.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcomingMeetings.map((m) => (
                <li key={m.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{m.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {m.company_name} • {m.meeting_mode}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-medium text-slate-700">
                      {formatShortDate(m.scheduled_at)}
                    </p>
                    <p className="text-[11px] text-slate-500">{m.status}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Qualified / Won / Lost leads */}
      <div className="card-surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {viewingOther ? 'Qualified, Won & Lost Leads' : 'My Qualified, Won & Lost Leads'}
          </h3>
          <div className="flex rounded-lg bg-slate-100 p-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setLeadTab(t.key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  leadTab === t.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t.label} ({t.count})
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Company</th>
                <th className="px-4 py-3 text-left">Contact</th>
                <th className="px-4 py-3 text-left">Country</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-left">Priority</th>
                <th className="px-4 py-3 text-left">Next Follow-up</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {tabLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No leads in this list yet.
                  </td>
                </tr>
              ) : (
                tabLeads.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <button
                        type="button"
                        onClick={() => setDetailLeadId(l.id)}
                        className="hover:underline text-left"
                      >
                        {l.company_name}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{l.contact_person}</td>
                    <td className="px-4 py-3 text-slate-700">{l.country_name}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={l.lead_status} />
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={l.priority} />
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatShortDate(l.next_follow_up_date)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 bg-slate-50 px-5 py-2 text-[11px] text-slate-500">
          Showing the 100 most recently updated leads. Use the Leads page for the complete list.
        </p>
      </div>

      <LeadDetailDrawer
        leadId={detailLeadId}
        onClose={() => setDetailLeadId(null)}
        onUpdated={loadAll}
      />
    </div>
  );
}