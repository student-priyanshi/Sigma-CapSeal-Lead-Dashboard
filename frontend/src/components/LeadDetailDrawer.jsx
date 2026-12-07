import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Video,
  X,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import {
  ACTIVITY_TYPES,
  BLOCKER_TYPES,
  LEAD_STATUSES,
  MEETING_STATUSES,
  formatShortDate,
} from '../constants/leadConstants.js';
import { DemoBadge, PriorityBadge, StatusBadge } from './StatusBadge.jsx';

const ACTIVITY_ICON = {
  'Email Sent': Mail,
  WhatsApp: MessageSquare,
  Call: Phone,
  'Reply Received': CheckCircle2,
  'Meeting Discussion': Video,
  'Follow-up': Clock,
};

export function LeadDetailDrawer({ leadId, onClose, onUpdated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('outreach');

  // Outreach form
  const [activityType, setActivityType] = useState('Email Sent');
  const [activityDate, setActivityDate] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );
  const [activityDesc, setActivityDesc] = useState('');
  const [activityOwner, setActivityOwner] = useState(() => {
    const u = JSON.parse(localStorage.getItem('sigma_user') || '{}');
    return u.full_name || '';
  });

  // Meeting form
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingAt, setMeetingAt] = useState('');
  const [meetingStatus, setMeetingStatus] = useState('Pending Confirmation');
  const [meetingLocation, setMeetingLocation] = useState('');

  // Follow-up form
  const [fuAction, setFuAction] = useState('');
  const [fuDue, setFuDue] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadDetail = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/leads/${leadId}`);
      setData(res.data);
      setMeetingTitle(
        `Sigma CapSeal Demo - ${res.data.lead.company_name.replace('[DEMO] ', '')}`
      );
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load lead details.');
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  if (!leadId) return null;

  const handleStatusChange = async (newStatus) => {
    try {
      await apiClient.patch(`/leads/${leadId}/status`, { lead_status: newStatus });
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update status.');
    }
  };

  const handleBlockerChange = async (blockerType) => {
    try {
      await apiClient.put(`/leads/${leadId}`, { blocker_type: blockerType });
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update blocker.');
    }
  };

  const handleAddActivity = async (e) => {
    e.preventDefault();
    if (!activityDesc.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await apiClient.post('/outreach', {
        lead_id: leadId,
        activity_type: activityType,
        activity_date: new Date(activityDate).toISOString(),
        description: activityDesc,
        owner_name: activityOwner,
      });
      setActivityDesc('');
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to log outreach activity.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMeeting = async (e) => {
    e.preventDefault();
    if (!meetingTitle.trim() || !meetingAt) return;
    setSubmitting(true);
    setError('');
    try {
      await apiClient.post('/meetings', {
        lead_id: leadId,
        title: meetingTitle,
        scheduled_at: new Date(meetingAt).toISOString(),
        status: meetingStatus,
        location_or_link: meetingLocation,
      });
      setMeetingAt('');
      setMeetingLocation('');
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to book meeting.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateMeetingStatus = async (meetingId, status) => {
    try {
      await apiClient.put(`/meetings/${meetingId}`, { status });
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update meeting.');
    }
  };

  const handleAddFollowUp = async (e) => {
    e.preventDefault();
    if (!fuAction.trim() || !fuDue) return;
    setSubmitting(true);
    setError('');
    try {
      await apiClient.post('/followups', {
        lead_id: leadId,
        next_action: fuAction,
        due_date: fuDue,
        priority: data?.lead?.priority || 'Medium',
      });
      setFuAction('');
      setFuDue('');
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add follow-up.');
    } finally {
      setSubmitting(false);
    }
  };

  const lead = data?.lead;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
      <div className="bg-white w-full max-w-2xl h-full shadow-2xl flex flex-col">
        <div className="px-6 py-4 bg-navy-900 text-white flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-semibold truncate">
                {lead ? lead.company_name : 'Loading...'}
              </h2>
              {lead?.is_demo && <DemoBadge />}
            </div>
            {lead && (
              <p className="text-xs text-slate-300 mt-1">
                {lead.contact_person}
                {lead.designation ? ` • ${lead.designation}` : ''} • {lead.country_name}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading && !lead ? (
          <div className="p-8 text-sm text-slate-500">Loading lead details...</div>
        ) : lead ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            {/* Quick Status & Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <span className="text-[11px] font-semibold uppercase text-slate-500">
                  Lead Status
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <select
                    value={lead.lead_status}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                  >
                    {LEAD_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <StatusBadge status={lead.lead_status} />
                </div>
              </div>

              <div>
                <span className="text-[11px] font-semibold uppercase text-slate-500">
                  Blocker Status
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <select
                    value={lead.blocker_type || 'none'}
                    onChange={(e) => handleBlockerChange(e.target.value)}
                    className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                  >
                    {BLOCKER_TYPES.map((b) => (
                      <option key={b.value} value={b.value}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <PriorityBadge priority={lead.priority} />
                </div>
              </div>

              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  <strong>Email:</strong> {lead.email || '—'}
                </p>
                <p>
                  <strong>Phone:</strong> {lead.phone || '—'}
                </p>
                <p>
                  <strong>Owner:</strong> {lead.assigned_owner || '—'}
                </p>
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  <strong>Requirement:</strong> {lead.product_requirement || '—'}
                </p>
                <p>
                  <strong>Qualified:</strong> {lead.is_qualified ? 'Yes' : 'No'}
                </p>
                <p>
                  <strong>Next Follow-up:</strong>{' '}
                  {formatShortDate(lead.next_follow_up_date)}
                </p>
              </div>
            </div>

            {/* Tabs */}
            <div className="border-b border-slate-200 flex gap-4">
              {[
                { id: 'outreach', label: `Outreach History (${data.outreachActivities.length})` },
                { id: 'meetings', label: `Meetings (${data.meetings.length})` },
                { id: 'followups', label: `Follow-ups (${data.followUps.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`pb-2.5 text-sm font-medium border-b-2 transition-colors ${
                    tab === t.id
                      ? 'border-navy-900 text-navy-900'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'outreach' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddActivity}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Log Outreach Activity
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {ACTIVITY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="datetime-local"
                      value={activityDate}
                      onChange={(e) => setActivityDate(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Owner name"
                      value={activityOwner}
                      onChange={(e) => setActivityOwner(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Describe email, WhatsApp message, call notes, or reply..."
                      value={activityDesc}
                      onChange={(e) => setActivityDesc(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      Log
                    </button>
                  </div>
                </form>

                <div className="space-y-3">
                  {data.outreachActivities.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-6">
                      No outreach activities recorded yet.
                    </p>
                  ) : (
                    data.outreachActivities.map((act) => {
                      const Icon = ACTIVITY_ICON[act.activity_type] || Clock;
                      return (
                        <div
                          key={act.id}
                          className="flex gap-3 p-3.5 rounded-xl border border-slate-200 bg-white"
                        >
                          <div className="w-8 h-8 rounded-lg bg-navy-900/5 text-navy-900 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900">
                                {act.activity_type}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {new Date(act.activity_date).toLocaleString()} •{' '}
                                {act.owner_name}
                              </span>
                            </div>
                            <p className="text-sm text-slate-700 mt-1">
                              {act.description}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'meetings' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddMeeting}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Book Trade Show / Virtual Meeting
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Meeting title"
                      value={meetingTitle}
                      onChange={(e) => setMeetingTitle(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="datetime-local"
                      required
                      value={meetingAt}
                      onChange={(e) => setMeetingAt(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <select
                      value={meetingStatus}
                      onChange={(e) => setMeetingStatus(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {MEETING_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Booth # or Video Call link"
                      value={meetingLocation}
                      onChange={(e) => setMeetingLocation(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                  >
                    <Calendar className="w-4 h-4" />
                    Schedule Meeting
                  </button>
                </form>

                <div className="space-y-3">
                  {data.meetings.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-6">
                      No meetings scheduled for this lead.
                    </p>
                  ) : (
                    data.meetings.map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {m.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {new Date(m.scheduled_at).toLocaleString()} •{' '}
                            {m.location_or_link || m.meeting_mode}
                          </p>
                        </div>
                        <select
                          value={m.status}
                          onChange={(e) =>
                            handleUpdateMeetingStatus(m.id, e.target.value)
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        >
                          {MEETING_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {tab === 'followups' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddFollowUp}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Add Follow-up Task
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Next action..."
                      value={fuAction}
                      onChange={(e) => setFuAction(e.target.value)}
                      className="sm:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="date"
                      required
                      value={fuDue}
                      onChange={(e) => setFuDue(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                  >
                    <Plus className="w-4 h-4" />
                    Add Follow-up
                  </button>
                </form>

                <div className="space-y-2.5">
                  {data.followUps.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-6">
                      No follow-ups scheduled for this lead.
                    </p>
                  ) : (
                    data.followUps.map((f) => (
                      <div
                        key={f.id}
                        className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {f.next_action}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Due: {formatShortDate(f.due_date)} • Owner: {f.owner_name}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                            f.status === 'Completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {f.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
