// Per-employee performance worked out from the data they created: bills, estimates,
// walk-ins and attendance. Used by the Users page.

import dayjs from 'dayjs';
import { billsFor } from '../data/selectors';

/**
 * Periods for the performance figures. "This week" runs from today for 7 days, so the demo
 * data (which runs from today to 6 days ahead) is included.
 */
export const PERF_PERIODS = {
  week: { label: 'This week', range: () => [dayjs().startOf('day'), dayjs().add(6, 'day').endOf('day')] },
  month: { label: 'This month', range: () => [dayjs().startOf('month'), dayjs().endOf('month')] },
  all: { label: 'All time', range: () => [null, null] },
};

const within = (iso, [from, to]) => {
  if (!iso) return false;
  const t = dayjs(iso);
  return (!from || !t.isBefore(from)) && (!to || !t.isAfter(to));
};

/** Sign-in after this time counts as late. */
const LATE_AFTER = { hour: 10, minute: 0 };
const isLate = (iso) => {
  const t = dayjs(iso);
  return t.hour() > LATE_AFTER.hour || (t.hour() === LATE_AFTER.hour && t.minute() > LATE_AFTER.minute);
};

/**
 * Figures for every user in one pass. `gstOnly` limits bills to GST bills (the GST admin's view).
 * Returns { [userId]: { bills, gold, payout, margin, estimates, converted, conversion, walkIns, present, late } }.
 */
export function performanceByUser({ users, transactions, estimates, visits, attendance }, period, gstOnly) {
  const range = (PERF_PERIODS[period] ?? PERF_PERIODS.week).range();
  const out = Object.fromEntries(
    users.map((u) => [u.id, { bills: 0, gold: 0, payout: 0, margin: 0, estimates: 0, converted: 0, conversion: null, walkIns: 0, present: 0, late: 0 }]),
  );
  for (const t of billsFor(transactions, gstOnly)) {
    const p = out[t.createdBy];
    if (!p || t.status !== 'paid' || !within(t.createdAt, range)) continue;
    p.bills += 1;
    p.gold += Number(t.netWeight) || 0;
    p.payout += Number(t.amount) || 0;
    p.margin += Number(t.marginAmount) || 0;
  }
  for (const e of estimates) {
    const p = out[e.createdBy];
    if (!p || !within(e.createdAt, range)) continue;
    p.estimates += 1;
    if (e.status === 'converted') p.converted += 1;
  }
  for (const v of visits) {
    const p = out[v.createdBy];
    if (p && within(v.createdAt, range)) p.walkIns += 1;
  }
  for (const a of attendance) {
    const p = out[a.userId];
    if (!p || !a.signIn || !within(a.signIn, range)) continue;
    p.present += 1;
    if (isLate(a.signIn)) p.late += 1;
  }
  for (const p of Object.values(out)) p.conversion = p.estimates ? Math.round((p.converted / p.estimates) * 100) : null;
  return out;
}

/** "1 yr 2 mo", "5 mo", "12 days" since the join date. */
export function tenure(joinDate) {
  if (!joinDate) return '';
  const start = dayjs(joinDate);
  const now = dayjs();
  if (start.isAfter(now)) return '';
  const months = now.diff(start, 'month');
  if (months < 1) {
    const days = now.diff(start, 'day');
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} yr`, m && `${m} mo`].filter(Boolean).join(' ');
}
