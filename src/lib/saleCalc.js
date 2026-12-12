// Gold purchase ("sale") maths shared by the walk-in screen, admin approvals and services.
// Amount per ornament = net weight × purity% × rate per gram (24K). 24K counts as 100% of the rate set.

import { GST_PCT, KARATS, LTV_BANDS } from '../config';
import { round2, round3 } from './format';
import { rateShare } from './rates';

const num = (v) => (v === '' || v == null ? 0 : Number(v) || 0);

export const purityFor = (karat) => KARATS.find((k) => k.value === String(karat))?.purity ?? 0;

export function blankRow(rate, extra = {}) {
  return {
    key: Math.random().toString(36).slice(2, 10),
    ornament: null,
    pcs: 1,
    gross: '',
    stone: '',
    karat: '22',
    purity: purityFor('22'),
    test: 'Touchstone',
    rate: rate ?? '',
    ...extra,
  };
}

export const rowNet = (r) => round3(Math.max(0, num(r.gross) - num(r.stone)));
export const rowFactor = (r) => rowNet(r) * (rateShare(num(r.purity)) / 100); // gold grams priced at the 24K rate
export const rowAmount = (r) => round2(rowFactor(r) * num(r.rate));

/** Problems with one row, or null when it is fine. Empty rows are ignored by the caller. */
export function rowError(r, { priced = true } = {}) {
  if (!r.ornament) return 'Pick the ornament';
  if (!(num(r.gross) > 0)) return 'Enter gross weight';
  if (num(r.stone) < 0 || num(r.stone) >= num(r.gross)) return 'Stone must be less than gross';
  if (!(num(r.purity) > 0 && num(r.purity) <= 100)) return 'Purity must be 1–100%';
  if (priced && !(num(r.rate) > 0)) return 'Enter the rate';
  return null;
}

export const isBlankRow = (r) => !r.ornament && !num(r.gross) && !num(r.stone);

export function itemTotals(rows) {
  const used = rows.filter((r) => !isBlankRow(r));
  return {
    count: used.length,
    pieces: used.reduce((s, r) => s + (num(r.pcs) || 1), 0),
    gross: round3(used.reduce((s, r) => s + num(r.gross), 0)),
    stone: round3(used.reduce((s, r) => s + num(r.stone), 0)),
    net: round3(used.reduce((s, r) => s + rowNet(r), 0)),
    amount: round2(used.reduce((s, r) => s + rowAmount(r), 0)),
  };
}

/**
 * Changes the rows' rates so their amounts add up exactly to `target`.
 * Rates are scaled proportionally; the last row absorbs any paisa left over from rounding.
 */
export function rebalanceToTotal(rows, target) {
  const t = round2(num(target));
  const priced = rows.filter((r) => !isBlankRow(r) && rowFactor(r) > 0);
  if (!priced.length || t <= 0) return rows;
  const current = priced.reduce((s, r) => s + rowAmount(r), 0);
  const totalFactor = priced.reduce((s, r) => s + rowFactor(r), 0);
  const scale = (r) => (current > 0 ? num(r.rate) * (t / current) : t / totalFactor);
  let next = rows.map((r) => (priced.includes(r) ? { ...r, rate: Math.round(scale(r) * 10000) / 10000 } : r));
  const last = next.findLast((r) => !isBlankRow(r) && rowFactor(r) > 0);
  const diff = round2(t - next.reduce((s, r) => s + (isBlankRow(r) ? 0 : rowAmount(r)), 0));
  if (diff !== 0 && last) {
    const wanted = rowAmount(last) + diff;
    next = next.map((r) => (r === last ? { ...r, rate: wanted / rowFactor(r) } : r));
  }
  return next;
}

/** Changes one row's rate so its amount becomes `amount`. */
export function setRowAmount(row, amount) {
  const f = rowFactor(row);
  if (!(f > 0)) return row;
  return { ...row, rate: num(amount) / f };
}

export function blankPledge(extra = {}) {
  return { slipNo: '', institution: '', principal: '', interest: '', gross: '', karat: '22', purity: purityFor('22'), ...extra };
}

/** Gold in pledge: release amount and loan-to-value check from the pledge slip. */
export function pledgeCalc(p = {}, rate24 = 0) {
  const release = round2(num(p.principal) + num(p.interest));
  const goldValue = round2(num(p.gross) * (rateShare(num(p.purity)) / 100) * num(rate24));
  const exposure = release;
  const ltv = goldValue > 0 ? round2((exposure / goldValue) * 100) : null;
  const band = ltv == null ? null : LTV_BANDS.find((b) => ltv <= b.max);
  return { release, goldValue, exposure, ltv, band };
}

/**
 * Money summary for a sale.
 * calculated − margin = final offer (what admin approves); final − GST (if withheld) = customer receives.
 */
export function saleSummary({ items = [], marginAmount = 0, gstWithheld = false, approvedAmount = null, txnModel, pledge, rate24 }) {
  const t = itemTotals(items);
  if (txnModel === 'pledge_release') {
    // Purchase price = release paid to the lender (principal + interest, as approved) + balance paid to the
    // customer (entered when the gold is re-checked). The lender is always paid in full, so withheld GST comes
    // out of the balance; with no balance (older pledges) it comes out of the release, as before.
    const pc = pledgeCalc(pledge, rate24);
    const release = approvedAmount != null ? round2(num(approvedAmount)) : pc.release;
    const balance = round2(Math.max(0, num(pledge?.balance)));
    const final = round2(release + balance);
    const gst = gstWithheld ? round2((final * GST_PCT) / 100) : 0;
    const releasePaid = balance > 0 ? release : round2(release - gst);
    const balancePaid = balance > 0 ? round2(balance - gst) : 0;
    return { ...t, calculated: pc.release, margin: 0, offer: pc.release, release, balance, releasePaid, balancePaid, final, gst, payable: round2(final - gst), pledge: pc };
  }
  const margin = round2(Math.min(Math.max(0, num(marginAmount)), t.amount));
  const offer = round2(t.amount - margin);
  const final = approvedAmount != null ? round2(num(approvedAmount)) : offer;
  const gst = gstWithheld ? round2((final * GST_PCT) / 100) : 0;
  return { ...t, calculated: t.amount, margin, offer, final, gst, payable: round2(final - gst) };
}
