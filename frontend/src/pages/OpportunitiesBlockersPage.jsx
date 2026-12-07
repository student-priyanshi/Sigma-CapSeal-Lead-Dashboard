import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Flame,
  MailWarning,
  PhoneOff,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { COUNTRIES } from '../constants/leadConstants.js';
import { DemoBadge, PriorityBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { LeadDetailDrawer } from '../components/LeadDetailDrawer.jsx';

export function OpportunitiesBlockersPage() {
  const [data, setData] = useState(null);
  const [country, setCountry] = useState('All');
  const [loading, setLoading] = useState(true);
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/dashboard/opportunities-blockers', {
        params: { country },
      });
      setData(res.data);
    } catch (err) {
      setError(
        err.response?.data?.error || 'Failed to load opportunities and blockers.'
      );
    } finally {
      setLoading(false);
    }
  }, [country]);

  useEffect(() => {
    loadData();
    const handler = () => loadData();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadData]);

  const confirmMeeting = async (meetingId) => {
    try {
      await apiClient.put(`/meetings/${meetingId}`, { status: 'Confirmed' });
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to confirm meeting.');
    }
  };

  const clearBlocker = async (leadId) => {
    try {
      await apiClient.put(`/leads/${leadId}`, {
        blocker_type: 'none',
        blocker_notes: '',
      });
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to clear blocker.');
    }
  };

  if (loading && !data) {
    return (
      <div className="p-8 text-sm text-slate-500">
        Loading priority opportunities & blockers...
      </div>
    );
  }

  const renderLeadCardList = (items, emptyText, isBlocker = false) => {
    if (!items || items.length === 0) {
      return <p className="text-sm text-slate-500 py-4">{emptyText}</p>;
    }
    return (
      <div className="space-y-2.5">
        {items.map((l) => (
          <div
            key={l.id}
            className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-navy-700/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedLeadId(l.id)}
                className="text-left font-semibold text-sm text-slate-900 hover:text-navy-700 hover:underline flex items-center gap-1.5"
              >
                <span>{l.company_name}</span>
                {l.is_demo && <DemoBadge />}
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <PriorityBadge priority={l.priority} />
                <StatusBadge status={l.lead_status} />
              </div>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              {l.contact_person}
              {l.designation ? ` (${l.designation})` : ''} • {l.country_name} • Owner:{' '}
              {l.assigned_owner || 'Unassigned'}
            </p>
            {l.product_requirement && (
              <p className="text-xs text-slate-700 mt-1">
                <strong>Requirement:</strong> {l.product_requirement}
              </p>
            )}
            {isBlocker && (
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <p className="text-xs text-rose-700">
                  {l.blocker_notes || 'Blocker flagged — update details or outreach.'}
                </p>
                <button
                  type="button"
                  onClick={() => clearBlocker(l.id)}
                  className="text-xs font-medium text-emerald-700 hover:underline shrink-0"
                >
                  Mark Resolved
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Priority Opportunities & Blockers
          </h2>
          <p className="text-sm text-slate-500">
            Focus sales capacity on high-priority prospects, unconfirmed meetings, and active blockers.
          </p>
        </div>

        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
        >
          <option value="All">All Countries</option>
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* 6 Dedicated Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. High-priority companies */}
        <section className="card-surface p-5">
          <div className="flex items-center gap-2 mb-3">
            <Flame className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              High-Priority Companies ({data?.highPriorityCompanies?.length || 0})
            </h3>
          </div>
          {renderLeadCardList(
            data?.highPriorityCompanies,
            'No active high-priority companies.'
          )}
        </section>

        {/* 2. Interested prospects */}
        <section className="card-surface p-5">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Interested & Responded Prospects ({data?.interestedProspects?.length || 0})
            </h3>
          </div>
          {renderLeadCardList(
            data?.interestedProspects,
            'No leads currently in Interested or Responded stage.'
          )}
        </section>

        {/* 3. Meetings pending confirmation */}
        <section className="card-surface p-5">
          <div className="flex items-center gap-2 mb-3">
            <CalendarClock className="w-4 h-4 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Meetings Pending Confirmation (
              {data?.meetingsPendingConfirmation?.length || 0})
            </h3>
          </div>
          {!data?.meetingsPendingConfirmation?.length ? (
            <p className="text-sm text-slate-500 py-4">
              All scheduled meetings are confirmed or completed.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.meetingsPendingConfirmation.map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedLeadId(m.lead_id)}
                      className="text-left text-sm font-semibold text-slate-900 hover:underline"
                    >
                      {m.company_name} — {m.title}
                    </button>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {m.contact_person} • {m.country_name} •{' '}
                      {new Date(m.scheduled_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => confirmMeeting(m.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirm
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. No-response companies */}
        <section className="card-surface p-5">
          <div className="flex items-center gap-2 mb-3">
            <PhoneOff className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              No-Response Companies ({data?.noResponseCompanies?.length || 0})
            </h3>
          </div>
          {renderLeadCardList(
            data?.noResponseCompanies,
            'No companies flagged for no-response.',
            true
          )}
        </section>

        {/* 5. Wrong contact details */}
        <section className="card-surface p-5">
          <div className="flex items-center gap-2 mb-3">
            <MailWarning className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Wrong Contact Details ({data?.wrongContactDetails?.length || 0})
            </h3>
          </div>
          {renderLeadCardList(
            data?.wrongContactDetails,
            'No leads flagged with wrong/bounced contact details.',
            true
          )}
        </section>

        {/* 6. Other blockers */}
        <section className="card-surface p-5">
          <div className="flex items-center gap-2 mb-3">
            <AlertOctagon className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Other Blockers ({data?.otherBlockers?.length || 0})
            </h3>
          </div>
          {renderLeadCardList(
            data?.otherBlockers,
            'No other blockers currently recorded.',
            true
          )}
        </section>
      </div>

      <LeadDetailDrawer
        leadId={selectedLeadId}
        onClose={() => setSelectedLeadId(null)}
        onUpdated={loadData}
      />
    </div>
  );
}
