// Gold rates come only from the rate head office sets on the Gold rate page (the `rates` table).
// Nothing is fetched from outside. Every karat rate is derived from the 24K rate by purity, here,
// so screens, bills and totals all use exactly the same numbers.

import { KARATS } from '../config';

/**
 * Share of the 24K rate a karat gets, in %. The rate head office types in IS the 24K rate (100%),
 * so 24K is never discounted; 22K = 91.67%, 20K = 83.33%, 18K = 75% (karat ÷ 24).
 */
export const rateShare = (purity) => (Number(purity) >= 99.5 ? 100 : Number(purity));

/** ₹/g for a karat, from the 24K rate entered on the Gold rate page. */
export const karatRate = (rate24, purity) => (Number(rate24) > 0 ? Math.round(((Number(rate24) * rateShare(purity)) / 100) * 100) / 100 : 0);

/** Karats shown in rate tables (24K, 22K, 20K, 18K). */
export const RATE_KARATS = KARATS;

/** The rate row in force on `day` (the latest one set on or before it), or null. */
export function rateForDay(rates, day) {
  const sorted = [...rates].filter((r) => r.date <= day).sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt));
  return sorted[0] ?? null;
}

/**
 * Everything a screen needs about the current rate:
 * { rate, isToday, previous, change: { abs, pct } | null }
 */
export function rateSummary(rates, day) {
  const rate = rateForDay(rates, day);
  const previous = rate ? rateForDay(rates.filter((r) => r.date < rate.date), rate.date) : null;
  const change = rate && previous?.cash ? { abs: rate.cash - previous.cash, pct: ((rate.cash - previous.cash) / previous.cash) * 100, since: previous.date } : null;
  return { rate, isToday: rate?.date === day, previous, change };
}
