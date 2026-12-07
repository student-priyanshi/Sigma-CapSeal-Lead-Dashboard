import { AppError } from '../middleware/errorHandler.js';

export function getMondayThursdayMeta(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new AppError('Report date must be in YYYY-MM-DD format.', 400);
  }
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new AppError('Invalid report date.', 400);
  }
  const dow = d.getUTCDay(); // 1 = Monday, 4 = Thursday
  if (dow !== 1 && dow !== 4) {
    throw new AppError(
      'Reports can only be generated for Monday or Thursday dates.',
      400
    );
  }
  const reportDay = dow === 1 ? 'Monday' : 'Thursday';
  // Monday covers Thu-Mon (4 days back); Thursday covers Mon-Thu (3 days back)
  const lookbackDays = dow === 1 ? 4 : 3;
  const start = new Date(d);
  start.setUTCDate(start.getUTCDate() - lookbackDays);

  return {
    report_date: dateStr,
    report_day: reportDay,
    period_start: start.toISOString().slice(0, 10),
    period_end: dateStr,
  };
}

export function getScheduleMondaysAndThursdays(weeksBack = 6, weeksForward = 2) {
  const today = new Date();
  const base = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const results = [];
  const startOffset = -weeksBack * 7;
  const endOffset = weeksForward * 7;

  for (let i = endOffset; i >= startOffset; i -= 1) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() + i);
    const dow = d.getUTCDay();
    if (dow === 1 || dow === 4) {
      results.push({
        date: d.toISOString().slice(0, 10),
        day: dow === 1 ? 'Monday' : 'Thursday',
      });
    }
  }
  return results;
}
