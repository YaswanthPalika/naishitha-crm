// Pure helpers that derive numbers from data. Used by both screens and services.

import dayjs from 'dayjs';

// The single source for the gold rate lives in lib/rates.js; re-exported so existing imports keep working.
export { rateForDay } from '../lib/rates';

export function registerFor(registers, branchId, day) {
  return registers.find((r) => r.branchId === branchId && r.date === day) ?? null;
}

export function registerSummary(registers, cash, branchId, day) {
  const register = registerFor(registers, branchId, day);
  const entries = cash
    .filter((e) => e.branchId === branchId && e.date === day)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const cashIn = entries.filter((e) => e.kind === 'in').reduce((s, e) => s + e.amount, 0);
  const cashOut = entries.filter((e) => e.kind === 'out').reduce((s, e) => s + e.amount, 0);
  const opening = register?.opening ?? 0;
  return { register, entries, opening, cashIn, cashOut, balance: opening + cashIn - cashOut };
}

/** Bill numbers whose cash entries the GST-only admin doesn't see (non-GST bills). */
export const hiddenBillNos = (transactions, gstOnly) => new Set(gstOnly ? transactions.filter((t) => !isGstBill(t)).map((t) => t.billNo) : []);

/**
 * Register summary as this user sees it. For the GST-only admin the payouts of non-GST bills are left out. To keep
 * their books continuous (yesterday's closing = today's opening, same variance as the real one), the opening is
 * shifted by everything hidden before this day and the counted closing by everything hidden up to the end of it.
 * To turn an amount typed in their view back into real cash: opening − hiddenBefore, closing count − hiddenNet.
 */
export function registerView(registers, cash, branchId, day, hidden) {
  const s = registerSummary(registers, cash, branchId, day);
  if (!hidden?.size) return { ...s, hiddenBefore: 0, hiddenNet: 0 };
  const isHidden = (e) => e.ref && hidden.has(e.ref) && (e.category === 'payout' || e.category === 'payout_reversal');
  const net = (list) => list.reduce((t, e) => t + (e.kind === 'out' ? e.amount : -e.amount), 0);
  const hiddenBefore = net(cash.filter((e) => e.branchId === branchId && e.date < day && isHidden(e)));
  const hiddenToday = net(s.entries.filter(isHidden));
  const hiddenNet = hiddenBefore + hiddenToday;
  const entries = s.entries.filter((e) => !isHidden(e));
  const cashIn = entries.filter((e) => e.kind === 'in').reduce((t, e) => t + e.amount, 0);
  const cashOut = entries.filter((e) => e.kind === 'out').reduce((t, e) => t + e.amount, 0);
  const opening = s.register ? s.opening + hiddenBefore : 0;
  const register = s.register
    ? { ...s.register, opening, closingCounted: s.register.closingCounted != null ? s.register.closingCounted + hiddenNet : null }
    : s.register;
  return { ...s, register, entries, opening, cashIn, cashOut, balance: opening + cashIn - cashOut, hiddenBefore, hiddenNet };
}

/** Most recent closing balance before `day`, used to suggest the next opening. */
export function lastClosing(registers, branchId, day) {
  const prev = registers
    .filter((r) => r.branchId === branchId && r.date < day && r.closingCounted != null)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return prev?.closingCounted ?? 0;
}

export const isToday = (iso) => Boolean(iso) && dayjs(iso).isSame(dayjs(), 'day');

/** A customer counts as "today's" if they registered or visited today. */
export const isTodayCustomer = (c) => Boolean(c) && (isToday(c.createdAt) || isToday(c.lastVisitAt));

/** A bill counts as a GST bill when GST was withheld on it. */
export const isGstBill = (t) => (Number(t?.gstAmount) || 0) > 0;

/** Bills a user may see: the GST admin sees GST bills only, everyone else sees them all. */
export const billsFor = (rows, gstOnly) => (gstOnly ? rows.filter(isGstBill) : rows);

export function inScope(rows, branchId) {
  return branchId ? rows.filter((r) => r.branchId === branchId) : rows;
}

/** A day's rate is locked once any bill, estimate or sale has been made that day. */
export function rateLockedIn({ transactions = [], estimates = [], sales = [] }, date) {
  const same = (iso) => iso && dayjs(iso).format('YYYY-MM-DD') === date;
  return transactions.some((t) => same(t.createdAt)) || estimates.some((e) => same(e.createdAt)) || sales.some((x) => same(x.createdAt));
}

export function kycComplete(c) {
  return Boolean(c?.idType && c?.idNumber);
}

export function branchLabel(branch) {
  return branch ? `${branch.name} (${branch.code})` : '—';
}
