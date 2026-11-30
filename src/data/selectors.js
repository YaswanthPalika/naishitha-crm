// Pure helpers that derive numbers from data. Used by both screens and services.

import dayjs from 'dayjs';

export function rateForDay(rates, day) {
  const sorted = [...rates].filter((r) => r.date <= day).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return sorted[0] ?? null;
}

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

export function kycComplete(c) {
  return Boolean(c?.idType && c?.idNumber);
}

export function branchLabel(branch) {
  return branch ? `${branch.name} (${branch.code})` : '—';
}
