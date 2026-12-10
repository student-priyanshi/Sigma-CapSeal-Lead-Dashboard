import { AppError } from '../middleware/errorHandler.js';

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

export const USER_ROLES = ['admin', 'manager', 'sales'];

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

export const FOLLOW_UP_STATUSES = ['Pending', 'Completed', 'Cancelled'];

export const BLOCKER_TYPES = ['none', 'no_response', 'wrong_contact', 'other'];

export function requireFields(body, fields) {
  const missing = fields.filter((f) => {
    const val = body?.[f];
    return val === undefined || val === null || String(val).trim() === '';
  });
  if (missing.length > 0) {
    throw new AppError(`Missing required field(s): ${missing.join(', ')}`, 400);
  }
}

export function validateEnum(value, allowed, fieldName) {
  if (value === undefined || value === null || value === '') return;
  if (!allowed.includes(value)) {
    throw new AppError(
      `Invalid ${fieldName}. Allowed values: ${allowed.join(', ')}`,
      400
    );
  }
}

export function normalizeOptionalDate(val, fieldName = 'date') {
  if (val === undefined || val === null || String(val).trim() === '') {
    return null;
  }
  const str = String(val).trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(str);
  if (isoMatch) {
    const parsed = new Date(`${isoMatch[1]}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return isoMatch[1];
    }
  }
  const fallback = new Date(str);
  if (Number.isNaN(fallback.getTime())) {
    throw new AppError(`Invalid date format for ${fieldName}. Expected YYYY-MM-DD.`, 400);
  }
  return fallback.toISOString().slice(0, 10);
}

export function validateEmailOptional(email) {
  if (!email || String(email).trim() === '') return '';
  const trimmed = String(email).trim();
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!re.test(trimmed)) {
    throw new AppError(`Invalid email address: ${trimmed}`, 400);
  }
  return trimmed;
}

export function parsePositiveInt(val, fieldName = 'id') {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(`Invalid ${fieldName}.`, 400);
  }
  return num;
}