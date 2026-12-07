import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const inrFmt = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const inrShortFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

const num = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

export const inr = (n) => inrFmt.format(num(n));
export const inrShort = (n) => inrShortFmt.format(num(n));
export const grams = (n) => `${num(n).toFixed(3)} g`;

export const fmtDate = (d) => (d ? dayjs(d).format('DD MMM YYYY') : '—');
export const fmtDateTime = (d) => (d ? dayjs(d).format('DD MMM YYYY, hh:mm A') : '—');
export const fmtTime = (d) => (d ? dayjs(d).format('hh:mm A') : '—');
export const fromNow = (d) => (d ? dayjs(d).fromNow() : '—');

export const todayKey = () => dayjs().format('YYYY-MM-DD');
export const dayKey = (d) => dayjs(d).format('YYYY-MM-DD');

/** Indian financial year label, e.g. "2026-27" for 1 Apr 2026 – 31 Mar 2027. */
export function financialYear(d = new Date()) {
  const x = dayjs(d);
  const start = x.month() >= 3 ? x.year() : x.year() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** Two-digit start year of the financial year, e.g. "26" for 2026-27 (used in bill numbers). */
export const fyYear = (d = new Date()) => financialYear(d).slice(2, 4);

export const round2 = (n) => Math.round(n * 100) / 100;
export const round3 = (n) => Math.round(n * 1000) / 1000;

export function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export const maskAccount = (acc = '') => (acc.length > 4 ? `•••• ${acc.slice(-4)}` : acc);

export function hoursBetween(a, b) {
  if (!a || !b) return null;
  const mins = dayjs(b).diff(dayjs(a), 'minute');
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

export function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

/** Whole number in Indian words (crore / lakh / thousand / hundred). */
function wholeWords(n) {
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${wholeWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(`${parts.length ? 'and ' : ''}${twoDigits(rest)}`);
  return parts.join(' ');
}

/** ₹ amount in words, e.g. "Rupees Forty Two Thousand Seven and Sixty Nine Paise Only". */
export function rupeesInWords(amount) {
  const value = Math.round((Number(amount) || 0) * 100);
  const rupees = Math.floor(value / 100);
  const paise = value % 100;
  return `Rupees ${wholeWords(rupees)}${paise ? ` and ${twoDigits(paise)} Paise` : ''} Only`;
}

/** Shows only the last 4 characters, e.g. XXXX-XXXX-0472. */
export function maskId(id) {
  const v = String(id ?? '').replace(/\s/g, '');
  if (!v) return '—';
  return v.length <= 4 ? v : `XXXX-XXXX-${v.slice(-4)}`;
}
