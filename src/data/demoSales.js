// Demo gold purchases waiting at head office, so the Approvals page has something to review.
// Built from whatever customers, branches and rates are already stored, so it also works on
// browsers that have older demo data.

import dayjs from 'dayjs';
import { rateShare } from '../lib/rates';
import { blankPledge, purityFor, saleSummary } from '../lib/saleCalc';

/** A small placeholder "photo" (SVG) so the photo grids have something to show. */
function photo(label, hue = 42, shape = 'ring') {
  const art =
    shape === 'chain'
      ? '<path d="M70 150 Q160 60 250 150" fill="none" stroke="url(#g)" stroke-width="14" stroke-dasharray="18 8" stroke-linecap="round"/>'
      : shape === 'coin'
        ? '<circle cx="160" cy="118" r="58" fill="url(#g)"/><circle cx="160" cy="118" r="44" fill="none" stroke="#fff6" stroke-width="3"/>'
        : shape === 'doc'
          ? '<rect x="95" y="52" width="130" height="132" rx="10" fill="#fff" stroke="#c9b27a"/><rect x="112" y="74" width="58" height="58" rx="6" fill="#e9dcc0"/><rect x="180" y="80" width="30" height="6" fill="#bbb"/><rect x="180" y="96" width="30" height="6" fill="#bbb"/><rect x="112" y="146" width="96" height="6" fill="#bbb"/><rect x="112" y="160" width="70" height="6" fill="#bbb"/>'
          : shape === 'face'
            ? '<circle cx="160" cy="98" r="40" fill="#d9b48f"/><path d="M90 196 Q160 120 230 196Z" fill="#7a5c3a"/>'
            : '<circle cx="160" cy="120" r="52" fill="none" stroke="url(#g)" stroke-width="18"/><circle cx="160" cy="66" r="12" fill="#e8f4ff" stroke="#c9a54a" stroke-width="3"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},35%,92%)"/><stop offset="1" stop-color="hsl(${hue},30%,80%)"/></linearGradient>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6d77a"/><stop offset="0.5" stop-color="#c9962c"/><stop offset="1" stop-color="#f1cf6b"/></linearGradient></defs>
<rect width="320" height="240" fill="url(#bg)"/>${art}
<rect x="0" y="206" width="320" height="34" fill="#0006"/><text x="160" y="228" font-family="Arial" font-size="15" fill="#fff" text-anchor="middle">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const row = (ornament, gross, stone, karat, rate, extra = {}) => ({
  key: Math.random().toString(36).slice(2, 10),
  ornament,
  pcs: 1,
  gross,
  stone,
  karat: String(karat),
  purity: purityFor(String(karat)),
  test: 'Touchstone',
  rate,
  ...extra,
});

/** Rate per gram so that, after the margin, the branch's offer is `marginPct` below gold value. */
const priced = (rate24, marginPct) => Math.round(rate24 * (1 - marginPct / 100) * 100) / 100;

export function buildDemoSales({ customers, branches, rates, users, existingSales = [] }) {
  const today = dayjs().format('YYYY-MM-DD');
  const rate = [...rates].filter((r) => r.date <= today).sort((a, b) => b.date.localeCompare(a.date))[0];
  const rate24 = rate?.cash ?? 12100;
  const active = branches.filter((b) => b.active);
  if (!active.length) return [];
  const branchAt = (i) => active[i % active.length];
  const used = new Set();
  // KYC complete, active, not blacklisted; customers with a PAN first (large amounts need one).
  const ok = (x) => x.idType && x.idNumber && x.status !== 'inactive' && !x.blacklisted && !used.has(x.id);
  const customerFor = (branch) => {
    const c =
      customers.find((x) => x.branchId === branch.id && ok(x) && x.pan) ??
      customers.find((x) => x.branchId === branch.id && ok(x)) ??
      customers.find((x) => ok(x) && x.pan) ??
      customers.find(ok);
    if (c) used.add(c.id);
    return c;
  };
  const staffOf = (branch) => users.find((u) => u.branchId === branch.id && u.role === 'manager')?.id ?? users[0]?.id ?? null;

  const seq = {};
  const refFor = (branch) => {
    const prefix = `SR/${branch.code}/`;
    if (seq[prefix] == null) {
      seq[prefix] = existingSales
        .map((s) => s.ref)
        .filter((r) => r?.startsWith(prefix))
        .map((r) => parseInt(r.slice(prefix.length), 10))
        .filter(Number.isFinite)
        .reduce((m, n) => Math.max(m, n), 0);
    }
    seq[prefix] += 1;
    return `${prefix}${String(seq[prefix]).padStart(4, '0')}`;
  };

  const specs = [
    {
      // Gold in hand, cash payout, three ornaments.
      branch: 0, minutesAgo: 18, txnModel: 'gold_in_hand', payoutMode: 'cash', margin: 2.5, gst: false,
      items: (r) => [row('Chain', 18.42, 0.3, 22, r), row('Bangles (Valayal)', 24.1, 0.6, 22, r, { pcs: 2 }), row('Ring (Modiram)', 4.25, 0.15, 18, r)],
      photos: [photo('Chain · 18.42 g', 42, 'chain'), photo('Bangles · 24.10 g', 36, 'ring'), photo('Ring · 4.25 g', 48, 'ring')],
    },
    {
      // Gold in hand to the customer's bank account, GST withheld, branch asks for a higher price.
      branch: 1, minutesAgo: 42, txnModel: 'gold_in_hand', payoutMode: 'account', margin: 3, gst: true, override: 0.015,
      items: (r) => [row('Necklace', 32.6, 1.4, 22, r, { test: 'XRF machine' }), row('Jimikki / Jhumka', 9.8, 0.9, 22, r, { pcs: 2 })],
      photos: [photo('Necklace · 32.60 g', 40, 'chain'), photo('Jhumkas · 9.80 g', 46, 'ring')],
    },
    {
      // Gold in pledge: the branch pays off a bank gold loan and takes the gold.
      branch: 0, minutesAgo: 75, txnModel: 'pledge_release', payoutMode: 'account', margin: 0, gst: false,
      items: (r) => [row('Thali Chain', 26.0, 0.4, 22, r), row('Bangles (Valayal)', 20.0, 0.5, 22, r, { pcs: 2 })],
      pledge: { slipNo: 'GL-2026-48213', institution: 'Indian Bank, Pendurthi', principal: 280000, interest: 6400, gross: 46, karat: '22', purity: purityFor('22') },
      photos: [photo('Pledge slip · GL-2026-48213', 30, 'doc'), photo('Bank estimate', 25, 'doc')],
    },
    {
      // 24K coin, cash, GST withheld.
      branch: 2, minutesAgo: 120, txnModel: 'gold_in_hand', payoutMode: 'cash', margin: 1.5, gst: true,
      items: (r) => [row('Coin', 10, 0, 24, r, { test: 'Hallmark (BIS)' })],
      photos: [photo('24K coin · 10 g', 45, 'coin')],
    },
    {
      // Already approved this morning, waiting for head office to record the payment.
      branch: 1, minutesAgo: 190, txnModel: 'gold_in_hand', payoutMode: 'cash', margin: 2, gst: false, status: 'approved',
      items: (r) => [row('Chain', 12.35, 0.2, 22, r), row('Pendant / Dollar', 3.1, 0.35, 22, r)],
      photos: [photo('Chain · 12.35 g', 42, 'chain'), photo('Pendant · 3.10 g', 50, 'coin')],
    },
  ];

  const out = [];
  specs.forEach((sp, i) => {
    const branch = branchAt(sp.branch);
    const customer = customerFor(branch);
    if (!customer) return;
    const createdAt = dayjs().subtract(sp.minutesAgo + 25, 'minute').toISOString();
    const submittedAt = dayjs().subtract(sp.minutesAgo, 'minute').toISOString();
    const isPledge = sp.txnModel === 'pledge_release';
    const items = sp.items(isPledge ? rate24 : priced(rate24, sp.margin));
    // Margin is what the branch keeps: the gold value at the full rate minus its offer.
    const fullValue = items.reduce((t, r) => t + Math.max(0, r.gross - r.stone) * (rateShare(r.purity) / 100) * rate24, 0);
    const offerValue = items.reduce((t, r) => t + Math.max(0, r.gross - r.stone) * (rateShare(r.purity) / 100) * r.rate, 0);
    const pricedItems = isPledge ? items : items.map((r) => ({ ...r, rate: rate24 }));
    const marginAmount = isPledge ? 0 : Math.round((fullValue - offerValue) * 100) / 100;
    const base = {
      items: pricedItems,
      marginAmount,
      gstWithheld: sp.gst,
      txnModel: sp.txnModel,
      rate24,
      pledge: isPledge ? { ...blankPledge(), ...sp.pledge } : null,
    };
    const offer = saleSummary(base).offer;
    const override = sp.override ? { amount: Math.round(offer * (1 + sp.override)), reason: 'Customer has a better quote from a nearby jeweller; regular customer.' } : null;
    const approved = sp.status === 'approved';
    const by = staffOf(branch);
    const sale = {
      id: `sale-demo-${i + 1}`,
      ref: refFor(branch),
      branchId: branch.id,
      customerId: customer.id,
      visitId: null,
      ...base,
      photos: sp.photos,
      payoutMode: sp.payoutMode,
      cashPart: null,
      bank:
        sp.payoutMode === 'cash'
          ? { holder: customer.name, relation: 'Self', accountNo: '', ifsc: '', bankName: '', branchName: '', location: '' }
          : isPledge
            ? { holder: 'Indian Bank Gold Loan A/c', relation: 'Pledge institution', accountNo: '6123450078', ifsc: 'IDIB000P087', bankName: 'Indian Bank', branchName: 'Pendurthi', location: '' }
            : { holder: customer.name, relation: 'Self', accountNo: '50100234567812', ifsc: 'HDFC0001234', bankName: 'HDFC Bank', branchName: branch.city || branch.name, location: '' },
      override,
      docs: {
        customerPhoto: [photo(customer.name, 210, 'face')],
        govtId: [photo('Govt ID (front)', 200, 'doc')],
        bankProof: sp.payoutMode === 'cash' ? [] : [photo('Passbook', 160, 'doc')],
      },
      pledgeStage: approved && isPledge ? 'approved' : null,
      status: approved ? 'approved' : 'pending',
      approvedAmount: approved ? offer : null,
      decisionNote: approved ? 'Checked photos and KYC.' : '',
      decidedAt: approved ? dayjs().subtract(sp.minutesAgo - 30, 'minute').toISOString() : undefined,
      decidedBy: approved ? users.find((u) => u.role === 'admin' && !u.gstOnly)?.id ?? null : undefined,
      transactionId: null,
      createdAt,
      createdBy: by,
      submittedAt,
      submittedBy: by,
      updatedAt: submittedAt,
    };
    sale.totals = saleSummary(approved ? { ...sale, approvedAmount: offer } : sale);
    out.push(sale);
  });
  return out;
}
