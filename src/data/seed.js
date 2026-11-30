// Dummy data generator. All names, phone numbers and IDs are made up.
// Dates are generated relative to "now" so the demo always looks current.

import dayjs from 'dayjs';
import { computeLine, totals } from '../lib/calc';
import { financialYear, round2 } from '../lib/format';
import { COMPANY, ORNAMENT_TYPES } from '../config';
import { buildDemoSales } from './demoSales';

function makeRng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  'Ramesh', 'Lakshmi', 'Srinivas', 'Padma', 'Venkatesh', 'Sujatha', 'Prasad', 'Kavitha', 'Naresh', 'Swathi',
  'Mohan', 'Anitha', 'Rajesh', 'Bhavani', 'Kiran', 'Sirisha', 'Satish', 'Madhavi', 'Ravi', 'Hema',
  'Gopal', 'Divya', 'Harish', 'Jyothi', 'Murali', 'Pavani', 'Sekhar', 'Rani', 'Vamsi', 'Sunitha',
];
const LAST = [
  'Ch.', 'K.', 'P.', 'B.', 'M.', 'G.', 'S.', 'V.', 'D.', 'T.', 'N.', 'Y.', 'R.', 'A.',
];
const AREAS = {
  'br-1': { city: 'Visakhapatnam', areas: ['Pendurthi', 'Sujatha Nagar', 'Chinamushidiwada', 'Vepagunta', 'Gopalapatnam'] },
  'br-2': { city: 'Visakhapatnam', areas: ['Gajuwaka', 'Auto Nagar', 'Sriharipuram', 'Kurmannapalem', 'Nathayyapalem'] },
  'br-3': { city: 'Srikakulam', areas: ['Balaga', 'Arasavalli', 'Peddapadu', 'Gujarathipeta', 'Day & Night Jn'] },
};
const BANKS = ['State Bank of India', 'Union Bank of India', 'Canara Bank', 'HDFC Bank', 'ICICI Bank', 'Indian Bank'];
const ENQUIRY_NOTES = [
  'Asked rate for a 22K chain (~20 g)',
  'Wants to release pledged gold from bank next week',
  'Comparing our rate with local jeweller',
  'Will bring old bangles after festival',
  'Asked about account payout timelines',
  'Enquired about selling a gold coin',
  'Wants a callback with today\'s rate',
];
const INSTITUTIONS = ['Muthoot Finance', 'Manappuram Finance', 'SBI gold loan', 'Union Bank gold loan', 'IIFL gold loan'];

export function buildSeed() {
  const r = makeRng(20261125);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const int = (a, b) => Math.floor(a + r() * (b - a + 1));
  const now = dayjs();

  /** A timestamp `daysAgo` days back at hh:mm, never later than now. */
  const at = (daysAgo, h, m) => {
    let t = now.subtract(daysAgo, 'day').hour(h).minute(m).second(0).millisecond(0);
    if (t.isAfter(now)) {
      // Early in the day: spread "today" items between midnight and now so they stay on today.
      const start = now.startOf('day');
      t = start.add(Math.floor(r() * Math.max(1, now.diff(start, 'minute'))), 'minute');
    }
    return t.toISOString();
  };
  const key = (iso) => dayjs(iso).format('YYYY-MM-DD');

  // ---------------------------------------------------------------- branches
  const branches = [
    { id: 'br-1', code: 'NSG01', name: 'Pendurthi', address: '1st Floor, Main Road, opp. Goshala, Pendurthi', city: 'Visakhapatnam', phone: '0891 2700101', active: true, createdAt: at(420, 10, 0) },
    { id: 'br-2', code: 'NSG02', name: 'Gajuwaka', address: 'Opp. RTC Depot, Old Gajuwaka', city: 'Visakhapatnam', phone: '0891 2700202', active: true, createdAt: at(300, 10, 0) },
    { id: 'br-3', code: 'NSG03', name: 'Srikakulam', address: 'Near Day & Night Junction, Srikakulam', city: 'Srikakulam', phone: '08942 270303', active: true, createdAt: at(150, 10, 0) },
  ];
  const branchById = Object.fromEntries(branches.map((b) => [b.id, b]));

  // ------------------------------------------------------------------- users
  const users = [
    { id: 'u-admin', name: 'Head Office Admin', username: 'naishitha', password: 'admin123', role: 'admin', branchId: null, phone: '9000000001' },
    { id: 'u-gst', name: 'Accounts Admin', username: 'admin', password: 'admin123', role: 'admin', gstOnly: true, branchId: null, phone: '9000000002' },
    { id: 'u-1', name: 'Sravani Kota', username: 'pendurthi', password: 'demo123', role: 'manager', branchId: 'br-1', phone: '9000000011' },
    { id: 'u-2', name: 'Anil Varma', username: 'gajuwaka', password: 'demo123', role: 'manager', branchId: 'br-2', phone: '9000000012' },
    { id: 'u-3', name: 'Deepika Mandala', username: 'srikakulam', password: 'demo123', role: 'manager', branchId: 'br-3', phone: '9000000013' },
    { id: 'u-4', name: 'Suresh Pilla', username: 'suresh', password: 'demo123', role: 'staff', branchId: 'br-1', phone: '9000000021' },
    { id: 'u-5', name: 'Lakshmi Gorle', username: 'lakshmi', password: 'demo123', role: 'staff', branchId: 'br-2', phone: '9000000022' },
  ].map((u) => ({ ...u, active: true, createdAt: at(200, 10, 0) }));
  const managerOf = (branchId) => users.find((u) => u.branchId === branchId && u.role === 'manager').id;

  // ------------------------------------------------------------------- rates
  const rates = [];
  const rateByDay = {};
  for (let d = 45; d >= 0; d--) {
    const cash = d === 0 ? 12100 : 12100 - d * 8 + int(-40, 40);
    const entry = {
      id: `rt-${d}`,
      date: now.subtract(d, 'day').format('YYYY-MM-DD'),
      cash,
      imps: cash + 80,
      silver: 150 + int(-4, 4),
      setBy: 'u-admin',
      createdAt: at(d, 9, 0),
    };
    rates.push(entry);
    rateByDay[d] = entry;
  }

  // --------------------------------------------------------------- customers
  const usedMobiles = new Set();
  const mobile = () => {
    let m;
    do m = String(pick([9, 8, 7, 6])) + String(int(100000000, 999999999));
    while (usedMobiles.has(m));
    usedMobiles.add(m);
    return m;
  };
  const branchPlan = ['br-1', 'br-1', 'br-2', 'br-3'];
  let customers = [];
  for (let i = 0; i < 48; i++) {
    const branchId = branchPlan[i % 4];
    const name = `${FIRST[i % FIRST.length]} ${pick(LAST)} ${pick(['Rao', 'Naidu', 'Kumar', 'Devi', 'Reddy', 'Babu', 'Prasad', 'Sri'])}`.replace(/\s+/g, ' ');
    const enquiryOnly = i % 7 === 6;
    const { city, areas } = AREAS[branchId];
    const hasBank = !enquiryOnly && r() < 0.55;
    const idType = enquiryOnly ? null : pick(['aadhaar', 'aadhaar', 'pan', 'voter']);
    const last4 = String(int(1000, 9999));
    customers.push({
      id: `c-${i + 1}`,
      code: '',
      branchId,
      name,
      mobile: mobile(),
      altMobile: r() < 0.3 ? mobile() : '',
      area: pick(areas),
      city,
      state: 'Andhra Pradesh',
      nominee: r() < 0.7 ? { name: `${pick(FIRST)} ${name.split(' ').slice(-1)[0]}`, relation: pick(['Spouse', 'Son', 'Daughter', 'Father', 'Mother']), phone: '' } : null,
      leadSource: pick(['Walk-in', 'Referral', 'Google', 'Facebook / Instagram', 'Hoarding / Banner', 'Existing customer']),
      payoutMode: hasBank ? pick(['cash', 'cash_account', 'account']) : 'cash',
      idType,
      idNumber: idType === 'aadhaar' ? `XXXX XXXX ${last4}` : idType === 'pan' ? `ABCPK${int(1000, 9999)}L` : idType === 'voter' ? `APV${int(1000000, 9999999)}` : '',
      pan: idType === 'pan' || r() < 0.3 ? `ABCP${pick(['K', 'R', 'S', 'V'])}${int(1000, 9999)}${pick(['L', 'M', 'Q'])}` : '',
      aadhaarLast4: enquiryOnly ? '' : last4,
      gstin: '',
      bank: hasBank
        ? { holder: name, bankName: pick(BANKS), accountNo: String(int(10000000, 99999999)) + String(int(1000, 9999)), ifsc: `SBIN000${int(1000, 9999)}` }
        : null,
      status: 'active',
      createdAt: at(int(8, 120), int(10, 17), int(0, 59)),
      lastVisitAt: null,
      enquiryOnly,
    });
  }
  customers.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  customers.forEach((c, i) => (c.code = `CUST-${String(i + 1).padStart(5, '0')}`));
  const kycCustomers = (branchId) => customers.filter((c) => c.branchId === branchId && !c.enquiryOnly);

  // ------------------------------------------- estimates, transactions, cash
  const estimates = [];
  const transactions = [];
  const visits = [];
  const cash = [];
  const registers = [];
  const seq = {};
  const nextSeq = (k) => (seq[k] = (seq[k] ?? 0) + 1);
  const billNo = (branchId, iso) => {
    const fy = financialYear(iso);
    const code = branchById[branchId].code;
    return `${fy}/${code}/${String(nextSeq(`bill:${branchId}:${fy}`)).padStart(4, '0')}`;
  };
  const estNo = (branchId) => `EST/${branchById[branchId].code}/${String(nextSeq(`est:${branchId}`)).padStart(4, '0')}`;
  const rnNo = (branchId) => `RN/${branchById[branchId].code}/${String(nextSeq(`rn:${branchId}`)).padStart(4, '0')}`;

  const makeItems = (daysAgo, basis) => {
    const rate = rateByDay[daysAgo];
    const lines = r() < 0.25 ? 2 : 1;
    const items = [];
    for (let k = 0; k < lines; k++) {
      items.push(
        computeLine(
          {
            ornament: pick(['Chain', 'Bangles', 'Ring', 'Necklace', 'Earrings', 'Mangalsutra']),
            basis,
            pcs: int(1, 3),
            gross: round2(3 + r() * 24),
            stone: r() < 0.3 ? round2(r() * 1.2) : 0,
            dust: round2(r() * 0.15),
            purity: pick([91.6, 91.6, 91.6, 87.5, 83.3, 75]),
            marginPct: pick([2, 3, 3, 4, 5]),
          },
          rate,
        ),
      );
    }
    return items;
  };

  const addCash = (branchId, iso, kind, category, amount, note, ref, by) => {
    cash.push({ id: `cash-${cash.length + 1}`, branchId, date: key(iso), kind, category, amount: round2(amount), note, ref, createdAt: iso, createdBy: by });
  };

  for (let d = 29; d >= 0; d--) {
    for (const b of branches) {
      const isToday = d === 0;
      const day = now.subtract(d, 'day');
      if (day.day() === 0 && d > 3) continue; // closed on Sundays (recent days always have data for demos)
      const opening = 1000000 + int(0, 4) * 50000;
      const openedAt = at(d, 9, int(30, 50));
      const reg = { id: `reg-${b.id}-${d}`, branchId: b.id, date: key(openedAt), opening, notes: '', openedBy: managerOf(b.id), openedAt, closedAt: null, closingCounted: null };
      registers.push(reg);
      let balance = opening;

      // Guaranteed activity today and in the last 3 days so demos always have data.
      const count = isToday ? (b.id === 'br-1' ? 3 : 2) : d <= 3 ? int(2, 3) : int(0, 2);
      for (let n = 0; n < count; n++) {
        const pool = kycCustomers(b.id);
        const c = pool[int(0, pool.length - 1)];
        let payoutMode = c.bank ? c.payoutMode : 'cash';
        const basis = payoutMode === 'cash' ? 'cash' : 'imps';
        const items = makeItems(d, basis);
        const t = totals(items);
        let cashAmount = payoutMode === 'cash' ? t.payable : payoutMode === 'cash_account' ? Math.min(t.payable, 50000) : 0;
        if (cashAmount > balance && c.bank) {
          payoutMode = 'account';
          cashAmount = 0;
        } else if (cashAmount > balance) continue;
        const estAt = at(d, 10 + n * 3, int(0, 40));
        let txnAtD = dayjs(estAt).add(int(8, 25), 'minute');
        if (txnAtD.isAfter(now)) txnAtD = now;
        const txnAt = txnAtD.toISOString();
        const by = n % 2 && b.id !== 'br-3' ? users.find((u) => u.branchId === b.id && u.role === 'staff')?.id ?? managerOf(b.id) : managerOf(b.id);
        const est = { id: `est-${estimates.length + 1}`, estNo: estNo(b.id), branchId: b.id, customerId: c.id, items, total: t.payable, status: 'converted', transactionId: null, createdAt: estAt, createdBy: by };
        const txn = {
          id: `txn-${transactions.length + 1}`,
          billNo: billNo(b.id, txnAt),
          branchId: b.id,
          customerId: c.id,
          estimateId: est.id,
          type: r() < 0.85 ? 'gold_in_hand' : 'pledge_release',
          items,
          grossWeight: t.gross,
          netWeight: t.net,
          amount: t.payable,
          payoutMode,
          cashAmount: round2(cashAmount),
          accountAmount: round2(t.payable - cashAmount),
          status: 'paid',
          cancelReason: '',
          createdAt: txnAt,
          createdBy: managerOf(b.id),
        };
        est.transactionId = txn.id;
        estimates.push(est);
        transactions.push(txn);
        visits.push({ id: `v-${visits.length + 1}`, branchId: b.id, customerId: c.id, broughtGold: true, outcome: 'estimate', createdAt: estAt, createdBy: by });
        if (cashAmount > 0) {
          addCash(b.id, txnAt, 'out', 'payout', cashAmount, `Payout to ${c.name}`, txn.billNo, txn.createdBy);
          balance -= cashAmount;
        }
      }

      if (!isToday) {
        reg.closedAt = at(d, 19, int(0, 30));
        // balance is finalised after renewal/recovery entries below
      }
    }
  }

  // one cancelled bill for realism
  const cancelled = transactions.find((t) => dayjs(t.createdAt).isBefore(now.subtract(9, 'day')) && t.cashAmount > 0);
  if (cancelled) {
    cancelled.status = 'cancelled';
    cancelled.cancelReason = 'Customer withdrew before handover — wrong purity entered';
    addCash(cancelled.branchId, dayjs(cancelled.createdAt).add(30, 'minute').toISOString(), 'in', 'payout_reversal', cancelled.cashAmount, 'Bill cancelled', cancelled.billNo, managerOf(cancelled.branchId));
  }

  // open and cancelled estimates
  const openPlan = [
    { d: 0, b: 'br-1', status: 'open' },
    { d: 1, b: 'br-2', status: 'open' },
    { d: 2, b: 'br-1', status: 'open' },
    { d: 3, b: 'br-3', status: 'open' },
    { d: 8, b: 'br-2', status: 'cancelled' },
    { d: 15, b: 'br-1', status: 'cancelled' },
  ];
  for (const p of openPlan) {
    const pool = kycCustomers(p.b);
    const c = pool[int(0, pool.length - 1)];
    const items = makeItems(p.d, 'cash');
    const createdAt = at(p.d, 16, int(0, 50));
    estimates.push({ id: `est-${estimates.length + 1}`, estNo: estNo(p.b), branchId: p.b, customerId: c.id, items, total: totals(items).payable, status: p.status, transactionId: null, createdAt, createdBy: managerOf(p.b) });
    visits.push({ id: `v-${visits.length + 1}`, branchId: p.b, customerId: c.id, broughtGold: true, outcome: 'estimate', createdAt, createdBy: managerOf(p.b) });
  }

  // ------------------------------------------------------ enquiries & visits
  const enquiries = [];
  const enquiryPlan = [
    { d: 0, follow: 2, status: 'open' },
    { d: 1, follow: 0, status: 'open' },
    { d: 3, follow: -1, status: 'open' },
    { d: 4, follow: 0, status: 'open' },
    { d: 6, follow: 5, status: 'open' },
    { d: 9, follow: -3, status: 'open' },
    { d: 12, follow: null, status: 'closed' },
    { d: 18, follow: null, status: 'closed' },
  ];
  const enquiryCustomers = customers.filter((c) => c.enquiryOnly);
  enquiryPlan.forEach((p, i) => {
    const c = enquiryCustomers[i % enquiryCustomers.length];
    const createdAt = at(p.d, 12, int(0, 59));
    enquiries.push({
      id: `enq-${i + 1}`,
      branchId: c.branchId,
      customerId: c.id,
      note: ENQUIRY_NOTES[i % ENQUIRY_NOTES.length],
      followUpDate: p.follow === null ? null : now.add(p.follow, 'day').format('YYYY-MM-DD'),
      status: p.status,
      createdAt,
      createdBy: managerOf(c.branchId),
    });
    visits.push({ id: `v-${visits.length + 1}`, branchId: c.branchId, customerId: c.id, broughtGold: false, outcome: 'enquiry', createdAt, createdBy: managerOf(c.branchId) });
  });

  // ---------------------------------------------------------------- renewals
  const renewals = [];
  const recoveries = [];
  const renewalPlan = [
    { d: 0, b: 'br-1', payoff: 185000, status: 'pending' },
    { d: 1, b: 'br-2', payoff: 92000, status: 'pending' },
    { d: 0, b: 'br-2', payoff: 64000, status: 'approved' },
    { d: 3, b: 'br-1', payoff: 120000, status: 'closed' },
    { d: 6, b: 'br-3', payoff: 240000, status: 'rejected' },
    { d: 12, b: 'br-2', payoff: 150000, status: 'in_recovery' },
  ];
  for (const p of renewalPlan) {
    const pool = kycCustomers(p.b);
    const c = pool[int(0, pool.length - 1)];
    const createdAt = at(p.d, 11, int(0, 50));
    const interest = round2((p.payoff * 2) / 100);
    const decided = p.status !== 'pending';
    const decidedAt = decided ? (dayjs(createdAt).add(40, 'minute').isAfter(now) ? now : dayjs(createdAt).add(40, 'minute')).toISOString() : null;
    const rn = {
      id: `rn-${renewals.length + 1}`,
      rnNo: rnNo(p.b),
      branchId: p.b,
      customerId: c.id,
      payoff: p.payoff,
      interestPct: 2,
      interest,
      institution: pick(INSTITUTIONS),
      goldDetails: `${int(1, 2)} chain, ${int(2, 4)} bangles ~${int(18, 60)} g`,
      status: p.status,
      decisionNote: p.status === 'rejected' ? 'Purity below policy threshold' : '',
      createdAt,
      createdBy: managerOf(p.b),
      decidedAt,
      decidedBy: decided ? 'u-admin' : null,
    };
    renewals.push(rn);
    if (['approved', 'closed', 'in_recovery'].includes(p.status) && registers.some((g) => g.branchId === p.b && g.date === key(decidedAt))) {
      addCash(p.b, decidedAt, 'out', 'renewal_funding', p.payoff, `Loan payoff for ${c.name}`, rn.rnNo, managerOf(p.b));
    }
    if (p.status === 'closed') {
      addCash(p.b, dayjs(decidedAt).add(4, 'hour').toISOString(), 'in', 'renewal_repayment', p.payoff + interest, `Re-pledge inflow + interest`, rn.rnNo, managerOf(p.b));
    }
    if (p.status === 'in_recovery') {
      const recoveredAt = at(p.d - 4, 15, 10);
      recoveries.push({
        id: 'rc-1',
        branchId: p.b,
        customerId: c.id,
        source: `Renewal ${rn.rnNo}`,
        renewalId: rn.id,
        atRisk: p.payoff + interest,
        recovered: 50000,
        path: 'cash',
        status: 'partial',
        assigneeId: managerOf(p.b),
        notes: 'Customer could not re-pledge same day. Paying in instalments.',
        createdAt: dayjs(decidedAt).add(1, 'day').toISOString(),
      });
      if (registers.some((g) => g.branchId === p.b && g.date === key(recoveredAt))) {
        addCash(p.b, recoveredAt, 'in', 'recovery', 50000, 'Instalment received', rn.rnNo, managerOf(p.b));
      }
    }
  }
  const rc2Customer = kycCustomers('br-1')[3];
  recoveries.push({
    id: 'rc-2',
    branchId: 'br-1',
    customerId: rc2Customer.id,
    source: 'Manual — short payment',
    renewalId: null,
    atRisk: 12000,
    recovered: 0,
    path: 'cash',
    status: 'open',
    assigneeId: 'u-4',
    notes: 'Excess cash paid at counter; customer agreed to return.',
    createdAt: at(5, 13, 0),
  });

  // a couple of manual cash entries
  for (const b of branches) {
    const reg = registers.find((g) => g.branchId === b.id && g.date === key(at(2, 12, 0)));
    if (reg) addCash(b.id, at(2, 13, 15), 'out', 'expense', int(400, 1800), 'Stationery and tea', '', managerOf(b.id));
  }

  // close past registers with their exact computed balance
  for (const reg of registers) {
    if (!reg.closedAt) continue;
    const entries = cash.filter((e) => e.branchId === reg.branchId && e.date === reg.date);
    const bal = entries.reduce((s, e) => s + (e.kind === 'in' ? e.amount : -e.amount), reg.opening);
    reg.closingCounted = round2(bal);
  }

  // ------------------------------------------------------------------ leads
  const leadPlan = [
    ['new', 0], ['new', 0], ['new', 1], ['contacted', 1], ['contacted', 2], ['hot', 0], ['hot', 2],
    ['warm', 1], ['warm', 3], ['warm', 5], ['cold', 7], ['cold', 10], ['appointment', 0], ['appointment', 1],
    ['visited', 2], ['converted', 4], ['converted', 9], ['lost', 12],
  ];
  const leads = leadPlan.map(([status, d], i) => {
    const branchId = branchPlan[i % 4];
    const staff = users.filter((u) => u.branchId === branchId);
    const createdAt = at(d + int(0, 3), int(10, 17), int(0, 59));
    return {
      id: `ld-${i + 1}`,
      branchId,
      name: `${pick(FIRST)} ${pick(['Rao', 'Naidu', 'Kumar', 'Devi', 'Reddy', 'Babu'])}`,
      mobile: mobile(),
      source: pick(['Google', 'Facebook / Instagram', 'Referral', 'Tele-calling', 'Pamphlet', 'Walk-in']),
      status,
      assignedTo: r() < 0.7 ? pick(staff).id : null,
      appointmentAt: status === 'appointment' ? now.add(d === 0 ? 0 : 1, 'day').hour(d === 0 ? 17 : 11).minute(0).second(0).toISOString() : null,
      notes: status === 'lost' ? 'Sold to another buyer' : '',
      customerId: null,
      createdAt,
      updatedAt: dayjs(createdAt).add(int(1, 20), 'hour').isAfter(now) ? createdAt : dayjs(createdAt).add(int(1, 20), 'hour').toISOString(),
    };
  });

  // ------------------------------------------------------------- attendance
  const attendance = [];
  for (const u of users.filter((x) => x.role !== 'admin')) {
    for (let d = 14; d >= 0; d--) {
      const day = now.subtract(d, 'day');
      if (day.day() === 0) continue;
      if (d === 0 && u.id === 'u-1') continue; // demo: Pendurthi manager hasn't signed in yet
      const signIn = at(d, 9, int(15, 50));
      if (d === 0 && dayjs(signIn).isAfter(now)) continue;
      attendance.push({
        id: `att-${attendance.length + 1}`,
        userId: u.id,
        branchId: u.branchId,
        date: key(signIn),
        signIn,
        signOut: d === 0 ? null : at(d, 18, int(10, 59)),
        note: '',
      });
    }
  }

  // --------------------------------------------------------------- messages
  const messages = [
    { id: 'm-1', fromBranchId: null, toBranchId: 'all', fromUserId: 'u-admin', subject: 'Gold rate updated for today', body: `Today's 24K cash rate is ₹12,100/g and IMPS rate is ₹12,180/g. Please quote only these rates.`, createdAt: at(0, 9, 5), readBy: ['u-2'] },
    { id: 'm-2', fromBranchId: 'br-2', toBranchId: null, fromUserId: 'u-2', subject: 'Cash top-up needed', body: 'Expecting two large walk-ins tomorrow. Please arrange an additional ₹5,00,000 for the Gajuwaka branch.', createdAt: at(1, 17, 40), readBy: [] },
    { id: 'm-3', fromBranchId: 'br-1', toBranchId: 'br-2', fromUserId: 'u-1', subject: 'Customer referred to your branch', body: 'A customer from Kurmannapalem will visit your branch tomorrow morning. Details are in the customer list.', createdAt: at(2, 15, 20), readBy: ['u-2'] },
    { id: 'm-4', fromBranchId: null, toBranchId: 'all', fromUserId: 'u-admin', subject: 'KYC reminder', body: 'PAN is mandatory for any bill above ₹2,00,000. Bills without PAN will not be approved.', createdAt: at(6, 10, 0), readBy: ['u-1', 'u-2', 'u-3'] },
  ];

  // last visit per customer
  for (const c of customers) {
    const last = visits.filter((v) => v.customerId === c.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    c.lastVisitAt = last?.createdAt ?? null;
    delete c.enquiryOnly;
  }

  const byDate = (a, b) => b.createdAt.localeCompare(a.createdAt);
  return {
    branches,
    users,
    customers,
    estimates: estimates.sort(byDate),
    transactions: transactions.sort(byDate),
    visits: visits.sort(byDate),
    leads,
    enquiries,
    renewals,
    recoveries,
    registers,
    cash,
    attendance,
    messages,
    rates,
    sales: buildDemoSales({ customers, branches, rates, users }),
    audit: [],
    dispatches: [],
    ornaments: ORNAMENT_TYPES.map((name, i) => ({
      id: `orn-${i + 1}`,
      code: String(1001 + i),
      name,
      metal: 'Gold',
      sort: i + 1,
      active: true,
    })),
    settings: [{ id: 'company', ...companyDefaults() }],
  };
}

/** Company profile printed on bills; head office can edit it in Company settings. */
export function companyDefaults() {
  const { gstSplit: _split, ...rest } = COMPANY;
  return { ...rest, address: '' };
}
