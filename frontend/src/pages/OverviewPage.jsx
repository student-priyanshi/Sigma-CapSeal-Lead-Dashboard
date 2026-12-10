import React, { useCallback, useEffect, useState } from 'react';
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
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Percent,
  Sparkles,
  Target,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client.js';
import { KpiCard } from '../components/KpiCard.jsx';

const PIE_COLORS = ['#059669', '#0284C7', '#E11D48'];

export function OverviewPage() {
  const [data, setData] = useState(null);
  const [team, setTeam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // 'all' = whole company, otherwise the id of one salesperson
  const [selectedOwner, setSelectedOwner] = useState('all');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Admin dashboard = whole company, or ONE salesperson when chosen in the drop-down.
      const [res, teamRes] = await Promise.all([
        apiClient.get('/dashboard/overview', {
          params: selectedOwner === 'all' ? {} : { owner_id: selectedOwner },
        }),
        apiClient.get('/dashboard/salespeople'),
      ]);
      setData(res.data);
      setTeam(teamRes.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, [selectedOwner]);

  useEffect(() => {
    loadOverview();
    const handler = () => loadOverview();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadOverview]);

  if (loading && !data) {
    return (
      <div className="p-8 text-sm text-slate-500">Loading pipeline overview...</div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  const {
    kpis,
    countryDistribution,
    qualifiedVsUnqualified,
    meetingsByCountry,
    weeklyPerformance,
    targetVsAchievement,
    performance,
  } = data;

  const viewingOne = selectedOwner !== 'all';
  const selectedName = data.owner?.full_name || 'Salesperson';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {viewingOne
              ? `Admin Dashboard — ${selectedName}`
              : 'Admin Dashboard — Company Overview'}
          </h2>
          <p className="text-sm text-slate-500">
            {viewingOne
              ? `Showing only the leads, follow-ups and meetings of ${selectedName}.`
              : 'Live Sigma CapSeal pipeline of ALL salespersons across USA, Vietnam, and Philippines.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedOwner}
            onChange={(e) => setSelectedOwner(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-800"
            aria-label="Choose salesperson"
          >
            <option value="all">All Salespersons (Company)</option>
            {(team?.salespeople || [])
              .filter((p) => p.role !== 'admin')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
          </select>
          <Link
            to="/leads"
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800"
          >
            Manage Leads
          </Link>
          <Link
            to="/admin/salespersons"
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            Salespersons
          </Link>
          <Link
            to="/reports"
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            Mon/Thu Reports
          </Link>
        </div>
      </div>

      {/* 6 Required KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4">
        <KpiCard
          title="Total Leads"
          value={kpis.totalLeads}
          subtitle="All tracked contacts (incl. unqualified)"
          icon={Users}
          accent="navy"
        />
        <KpiCard
          title="New Leads This Week"
          value={kpis.newLeadsThisWeek}
          subtitle="Added in the last 7 days"
          icon={Sparkles}
          accent="sky"
        />
        <KpiCard
          title="Qualified Leads"
          value={kpis.qualifiedLeads}
          subtitle="Strictly separate from Total Leads"
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          title="Meetings Booked"
          value={kpis.meetingsBooked}
          subtitle="Active scheduled meetings"
          icon={CalendarCheck2}
          accent="violet"
        />
        <KpiCard
          title="Pending Follow-ups"
          value={kpis.pendingFollowUps}
          subtitle={
            kpis.overdueFollowUps > 0
              ? `${kpis.overdueFollowUps} overdue task(s)`
              : 'All follow-ups on schedule'
          }
          icon={Clock}
          accent={kpis.overdueFollowUps > 0 ? 'rose' : 'amber'}
          alert={kpis.overdueFollowUps > 0}
        />
        <KpiCard
          title="Target vs Achievement"
          value={`${kpis.targetAchievementPct}%`}
          subtitle={`${kpis.totalLeads} / ${kpis.totalTargetLeads} target leads`}
          icon={Target}
          accent="navy"
        />
      </div>

      {/* Won / Lost / Conversion (company wide) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Won Leads"
          value={performance.wonLeads}
          subtitle="Closed deals (all salespersons)"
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
        {viewingOne ? (
          <KpiCard
            title="Pending Follow-ups"
            value={performance.pendingFollowUps}
            subtitle={`${performance.overdueFollowUps} overdue`}
            icon={Clock}
            accent={performance.overdueFollowUps > 0 ? 'rose' : 'amber'}
          />
        ) : (
          <KpiCard
            title="Unassigned Leads"
            value={team ? team.unassignedLeads : 0}
            subtitle="Not visible to any salesperson"
            icon={Users}
            accent={team && team.unassignedLeads > 0 ? 'amber' : 'navy'}
          />
        )}
      </div>

      {/* Every salesperson's individual performance */}
      <div className="card-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Salesperson Performance</h3>
            <p className="text-xs text-slate-500">Click a name to open that salesperson&apos;s dashboard</p>
          </div>
          <Link to="/admin/salespersons" className="text-xs font-medium text-navy-800 hover:underline">
            Manage accounts →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Salesperson</th>
                <th className="px-4 py-3 text-right">Leads</th>
                <th className="px-4 py-3 text-right">Qualified</th>
                <th className="px-4 py-3 text-right">Won</th>
                <th className="px-4 py-3 text-right">Lost</th>
                <th className="px-4 py-3 text-right">Conversion</th>
                <th className="px-4 py-3 text-right">Meetings</th>
                <th className="px-4 py-3 text-right">Overdue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {!team || team.salespeople.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                    No salesperson accounts yet.
                  </td>
                </tr>
              ) : (
                team.salespeople.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <Link to={`/admin/salespersons/${p.id}`} className="hover:underline">
                        {p.full_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right">{p.totalLeads}</td>
                    <td className="px-4 py-3 text-right">{p.qualifiedLeads}</td>
                    <td className="px-4 py-3 text-right text-green-700 font-semibold">{p.wonLeads}</td>
                    <td className="px-4 py-3 text-right text-rose-700">{p.lostLeads}</td>
                    <td className="px-4 py-3 text-right font-semibold">{p.conversionRate}%</td>
                    <td className="px-4 py-3 text-right">{p.meetingsBooked}</td>
                    <td className="px-4 py-3 text-right">{p.overdueFollowUps}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Country-wise Lead Distribution */}
        <div className="card-surface p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Country-wise Lead Distribution
            </h3>
            <p className="text-xs text-slate-500">
              Total leads vs Qualified leads by target country
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={countryDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="country" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="totalLeads"
                  name="Total Leads"
                  fill="#0B1E3B"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="qualifiedLeads"
                  name="Qualified Leads"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Qualified vs Unqualified Leads */}
        <div className="card-surface p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Qualified vs Unqualified Leads
            </h3>
            <p className="text-xs text-slate-500">
              Not Interested / Lost leads are tracked separately (never assumed Won)
            </p>
          </div>
          <div className="h-72">
            {kpis.totalLeads === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No leads recorded yet. Add leads to visualize qualification split.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={qualifiedVsUnqualified}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={92}
                    paddingAngle={3}
                    label={({ name, value }) => `${name}: ${value}`}
                  >
                    {qualifiedVsUnqualified.map((_, idx) => (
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

        {/* 3. Meetings Booked */}
        <div className="card-surface p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Meetings Booked by Country
            </h3>
            <p className="text-xs text-slate-500">
              Confirmed vs Pending Confirmation trade show & virtual meetings
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={meetingsByCountry}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="country" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="booked"
                  name="Total Booked"
                  fill="#6D28D9"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="confirmed"
                  name="Confirmed"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="pendingConfirmation"
                  name="Pending Confirmation"
                  fill="#D97706"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Weekly Lead Generation Performance */}
        <div className="card-surface p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Weekly Lead Generation Performance
            </h3>
            <p className="text-xs text-slate-500">
              8-week trend of new leads, qualified leads, and meetings booked
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="newLeads"
                  name="New Leads"
                  stroke="#0B1E3B"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="qualifiedLeads"
                  name="Qualified Leads"
                  stroke="#059669"
                  strokeWidth={2.5}
                />
                <Line
                  type="monotone"
                  dataKey="meetingsBooked"
                  name="Meetings Booked"
                  stroke="#7C3AED"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Target vs Achievement */}
        <div className="card-surface p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Target vs Achievement by Country
              </h3>
              <p className="text-xs text-slate-500">
                Lead target benchmark compared against total achieved and qualified leads
              </p>
            </div>
            <Link
              to="/country/USA"
              className="text-xs font-medium text-navy-800 hover:underline"
            >
              Adjust country targets →
            </Link>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={targetVsAchievement}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="country" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="target"
                  name="Target Leads"
                  fill="#94A3B8"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="achieved"
                  name="Total Achieved Leads"
                  fill="#0B1E3B"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="qualified"
                  name="Qualified Leads"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}