export const COUNTRIES = ['USA', 'Vietnam', 'Philippines'];

export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Responded',
  'Interested',
  'Qualified',
  'Meeting Booked',
  'Won',
  'Not Interested',
  'Lost',
];

export const PRIORITIES = ['High', 'Medium', 'Low'];

export const ACTIVITY_TYPES = [
  'Email Sent',
  'WhatsApp',
  'Call',
  'Reply Received',
  'Meeting Discussion',
  'Follow-up',
];

export const MEETING_STATUSES = [
  'Pending Confirmation',
  'Confirmed',
  'Completed',
  'Rescheduled',
  'Cancelled',
];

export const BLOCKER_TYPES = [
  { value: 'none', label: 'No Blocker' },
  { value: 'no_response', label: 'No Response' },
  { value: 'wrong_contact', label: 'Wrong Contact Details' },
  { value: 'other', label: 'Other Blocker' },
];

export const STATUS_COLORS = {
  New: 'bg-slate-100 text-slate-700 border-slate-200',
  Contacted: 'bg-sky-50 text-sky-700 border-sky-200',
  Responded: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Interested: 'bg-amber-50 text-amber-700 border-amber-200',
  Qualified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Meeting Booked': 'bg-violet-50 text-violet-700 border-violet-200',
  Won: 'bg-green-100 text-green-800 border-green-300',
  'Not Interested': 'bg-rose-50 text-rose-700 border-rose-200',
  Lost: 'bg-red-100 text-red-800 border-red-200',
};

export const PRIORITY_COLORS = {
  High: 'bg-rose-50 text-rose-700 border-rose-200',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200',
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
};

// Roles used by the role-based dashboards
export const ROLE_LABELS = {
  admin: 'Administrator',
  manager: 'Salesperson',
  sales: 'Salesperson',
};

export function formatShortDate(val) {
  if (!val) return '—';
  const str = String(val).slice(0, 10);
  return str;
}