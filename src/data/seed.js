// Dummy data generator. All names, phone numbers and IDs are made up.
// Dates are generated relative to "now" so the demo always looks current.

import dayjs from 'dayjs';
import { computeLine, totals } from '../lib/calc';
import { fyYear, round2 } from '../lib/format';
import { COMPANY, GST_PCT, ORNAMENT_TYPES, billPrefix } from '../config';
import { buildDemoSales } from './demoSales';

/**
 * Employee profile for each seeded user (demo values). Also used by db.js to fill these
 * fields onto users saved by older versions.
 */
const USER_PROFILES = {
  'u-admin': { employeeCode: 'EMP-0001', designation: 'Managing director', joinDays: 430, monthlySalary: 85000, performanceRating: 5, dob: '1984-03-12', email: 'md@naishithagold.in', address: 'MVP Colony, Visakhapatnam', emergency: ['Sirisha N', '9000001001'], aadhaarLast4: '4821' },
  'u-gst': { employeeCode: 'EMP-0002', designation: 'Accounts & GST officer', joinDays: 380, monthlySalary: 52000, performanceRating: 4, dob: '1990-07-25', email: 'accounts@naishithagold.in', address: 'Seethammadhara, Visakhapatnam', emergency: ['Ravi K', '9000001002'], aadhaarLast4: '7310' },
  'u-1': { employeeCode: 'EMP-0003', designation: 'Branch manager', joinDays: 410, monthlySalary: 32000, performanceRating: 4, dob: '1992-11-02', email: 'pendurthi@naishithagold.in', address: 'Pendurthi, Visakhapatnam', emergency: ['Kota Ramesh', '9000001003'], aadhaarLast4: '5562' },
  'u-2': { employeeCode: 'EMP-0004', designation: 'Branch manager', joinDays: 290, monthlySalary: 30000, performanceRating: 5, dob: '1989-01-18', email: 'gajuwaka@naishithagold.in', address: 'Old Gajuwaka, Visakhapatnam', emergency: ['Varma Lakshmi', '9000001004'], aadhaarLast4: '1189' },
  'u-3': { employeeCode: 'EMP-0005', designation: 'Branch manager', joinDays: 140, monthlySalary: 27000, performanceRating: 3, dob: '1995-05-30', email: 'srikakulam@naishithagold.in', address: 'Day & Night Junction, Srikakulam', emergency: ['Mandala Srinu', '9000001005'], aadhaarLast4: '9043' },
  'u-4': { employeeCode: 'EMP-0006', designation: 'Gold appraiser', joinDays: 260, monthlySalary: 19000, performanceRating: 4, dob: '1997-09-09', email: '', address: 'Sujatha Nagar, Visakhapatnam', emergency: ['Pilla Appa Rao', '9000001006'], aadhaarLast4: '6627' },
  'u-5': { employeeCode: 'EMP-0007', designation: 'Customer executive', joinDays: 120, monthlySalary: 16000, performanceRating: 3, dob: '1999-12-14', email: '', address: 'Kurmannapalem, Visakhapatnam', emergency: ['Gorle Satyam', '9000001007'], aadhaarLast4: '3058' },
};

export function userProfileDefaults(id, today = dayjs()) {
  const p = USER_PROFILES[id];
  if (!p) return {};
  return {
    employeeCode: p.employeeCode,
    designation: p.designation,
    joinDate: today.subtract(p.joinDays, 'day').format('YYYY-MM-DD'),
    dateOfBirth: p.dob,
    email: p.email,
    address: p.address,
    monthlySalary: p.monthlySalary,
    salaryMode: 'bank',
    salaryBank: { bankName: 'State Bank of India', accountNo: `3021${String(p.monthlySalary).padStart(8, '0')}`, ifsc: 'SBIN0001234' },
    emergencyContact: { name: p.emergency[0], phone: p.emergency[1] },
    aadhaarLast4: p.aadhaarLast4,
    notes: '',
    performanceRating: p.performanceRating,
    performanceNote: p.performanceRating >= 5 ? 'Consistently strong — top branch numbers.' : p.performanceRating >= 4 ? 'Reliable; keeps KYC complete.' : 'Improve walk-in conversion and punctuality.',
  };
}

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
// [ornament, approx. gross g, pieces] the customer says they will bring.
const ENQUIRY_GOLD = [['Chain', 20, 1], ['Bangles (Valayal)', 32.5, 4], ['Necklace', 28, 1], ['Coin', 8, 1], ['Ring (Modiram)', 6.5, 2], ['Thali Chain', 15, 1], ['Jimikki / Jhumka', 4.2, 2]];
const INSTITUTIONS = ['Muthoot Finance', 'Manappuram Finance', 'SBI gold loan', 'Union Bank gold loan', 'IIFL gold loan'];

export function buildSeed() {
  const r = makeRng(20261125);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const int = (a, b) => Math.floor(a + r() * (b - a + 1));
  // Demo activity runs from today to 6 days ahead. Day numbers below count back from the last
  // demo day, so `TODAY` (6) is today and 0 is six days from now.
  const TODAY = 6;
  const today = dayjs();
  const now = today.add(TODAY, 'day').endOf('day');

  /** A timestamp `daysAgo` days back from the last demo day, at hh:mm. */
  const at = (daysAgo, h, m) => {
    let t = now.subtract(daysAgo, 'day').hour(h).minute(m).second(0).millisecond(0);
    if (t.isSame(today, 'day') && t.isAfter(today)) {
      // Today's items stay before the current time: spread them between midnight and now.
      const start = today.startOf('day');
      t = start.add(Math.floor(r() * Math.max(1, today.diff(start, 'minute'))), 'minute');
    }
    return t.toISOString();
  };
  const key = (iso) => dayjs(iso).format('YYYY-MM-DD');

  // ---------------------------------------------------------------- branches
  const branches = [
    { id: 'br-1', code: 'NSG01', shortCode: 'PND', name: 'Pendurthi', address: '1st Floor, Main Road, opp. Goshala, Pendurthi', city: 'Visakhapatnam', phone: '0891 2700101', active: true, createdAt: at(420, 10, 0) },
    { id: 'br-2', code: 'NSG02', shortCode: 'GJW', name: 'Gajuwaka', address: 'Opp. RTC Depot, Old Gajuwaka', city: 'Visakhapatnam', phone: '0891 2700202', active: true, createdAt: at(300, 10, 0) },
    { id: 'br-3', code: 'NSG03', shortCode: 'SKL', name: 'Srikakulam', address: 'Near Day & Night Junction, Srikakulam', city: 'Srikakulam', phone: '08942 270303', active: true, createdAt: at(150, 10, 0) },
  ];
  const branchById = Object.fromEntries(branches.map((b) => [b.id, b]));

  // ------------------------------------------------------------------- users
  const users = [
    { id: 'u-admin', name: 'Head Office Admin', username: 'naishitha', password: 'admin123', role: 'admin', branchId: null, phone: '9000000001' },
    { id: 'u-gst', name: 'Accounts Admin', username: 'admin', password: 'admin123', role: 'admin', gstOnly: true, branchId: null, phone: '9000000002' },
    { id: 'u-1', name: 'Sravani Kota', username: 'pendurthi', password: 'demo123', role: 'manager', branchId: 'br-1', phone: '9000000011' },
    { id: 'u-2', name: 'Anil Varma', username: 'gajuwaka', password: 'demo123', role: 'manager', branchId: 'br-2', phone: '9000000012' },
    { id: 'u-3', name: 'Deepika Mandala', username: 'srikakulam', password: 'demo123', role: 'manager', branchId: 'br-3', phone: '9000000013' },
    { id: 'u-4', name: 'Suresh Pilla', username: 'suresh', password: 'demo123', role: 'manager', branchId: 'br-1', phone: '9000000021' },
    { id: 'u-5', name: 'Lakshmi Gorle', username: 'lakshmi', password: 'demo123', role: 'manager', branchId: 'br-2', phone: '9000000022' },
  ].map((u) => ({ ...u, ...userProfileDefaults(u.id, today), active: true, createdAt: at(200, 10, 0) }));
  const managerOf = (branchId) => users.find((u) => u.branchId === branchId && u.role === 'manager').id;

  // ------------------------------------------------------------------- rates
  const rates = [];
  const rateByDay = {};
  for (let d = TODAY; d >= 0; d--) {
    const cash = d === TODAY ? 12100 : 12100 + (TODAY - d) * 8 + int(-40, 40);
    const entry = {
      id: `rt-${d}`,
      date: now.subtract(d, 'day').format('YYYY-MM-DD'),
      cash,
      imps: cash + 80,
      silver: 150 + int(-4, 4),
      setBy: 'u-admin',
      createdAt: at(d, 9, 0),
      updatedBy: 'u-admin',
      updatedAt: at(d, 9, 0),
      reason: '',
      changeCount: 0,
      previous: null,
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
  // GST and non-GST bills have separate series: NSG/PND26/01 and NSG01/PND26/01.
  const billNo = (branchId, iso, gst) => {
    const prefix = billPrefix(branchById[branchId].shortCode, gst, fyYear(iso));
    return `${prefix}${String(nextSeq(`bill:${prefix}`)).padStart(2, '0')}`;
  };
  const estNo = (branchId) => `EST/${branchById[branchId].code}/${String(nextSeq(`est:${branchId}`)).padStart(4, '0')}`;
  const enqNo = (branchId) => `ENQ/${branchById[branchId].code}/${String(nextSeq(`enq:${branchId}`)).padStart(4, '0')}`;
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

  for (let d = TODAY; d >= 0; d--) {
    for (const b of branches) {
      const isToday = d === TODAY;
      const day = now.subtract(d, 'day');
      if (day.day() === 0 && !isToday) continue; // closed on Sundays (today always has data for demos)
      const opening = 1000000 + int(0, 4) * 50000;
      const openedAt = at(d, 9, int(30, 50));
      const reg = { id: `reg-${b.id}-${d}`, branchId: b.id, date: key(openedAt), opening, notes: '', openedBy: managerOf(b.id), openedAt, closedAt: null, closingCounted: null };
      registers.push(reg);
      let balance = opening;

      // Guaranteed activity every demo day.
      const count = isToday ? (b.id === 'br-1' ? 3 : 2) : int(1, 3);
      for (let n = 0; n < count; n++) {
        const pool = kycCustomers(b.id);
        const c = pool[int(0, pool.length - 1)];
        let payoutMode = c.bank ? c.payoutMode : 'cash';
        const basis = payoutMode === 'cash' ? 'cash' : 'imps';
        const items = makeItems(d, basis);
        const t = totals(items);
        // About 4 in 10 bills have GST withheld (3% of the final amount).
        const gstAmount = r() < 0.4 ? round2((t.payable * GST_PCT) / 100) : 0;
        const payable = round2(t.payable - gstAmount);
        let cashAmount = payoutMode === 'cash' ? payable : payoutMode === 'cash_account' ? Math.min(payable, 50000) : 0;
        if (cashAmount > balance && c.bank) {
          payoutMode = 'account';
          cashAmount = 0;
        } else if (cashAmount > balance) continue;
        const estAt = at(d, 10 + n * 3, int(0, 40));
        let txnAtD = dayjs(estAt).add(int(8, 25), 'minute');
        if (txnAtD.isSame(today, 'day') && txnAtD.isAfter(today)) txnAtD = today;
        const txnAt = txnAtD.toISOString();
        const by = n % 2 && b.id !== 'br-3' ? users.find((u) => u.branchId === b.id && u.role === 'manager' && u.id !== managerOf(b.id))?.id ?? managerOf(b.id) : managerOf(b.id);
        const est = { id: `est-${estimates.length + 1}`, estNo: estNo(b.id), branchId: b.id, customerId: c.id, items, total: t.payable, status: 'converted', transactionId: null, createdAt: estAt, createdBy: by };
        const txn = {
          id: `txn-${transactions.length + 1}`,
          billNo: billNo(b.id, txnAt, gstAmount > 0),
          branchId: b.id,
          customerId: c.id,
          estimateId: est.id,
          type: r() < 0.85 ? 'gold_in_hand' : 'pledge_release',
          items,
          grossWeight: t.gross,
          netWeight: t.net,
          approvedAmount: t.payable,
          gstAmount,
          amount: payable,
          payoutMode,
          cashAmount: round2(cashAmount),
          accountAmount: round2(payable - cashAmount),
          status: 'paid',
          cancelReason: '',
          createdAt: txnAt,
          createdBy: by,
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
        reg.closedBy = managerOf(b.id);
        // balance is finalised after renewal/recovery entries below
      }
    }
  }

  // one cancelled bill for realism
  const cancelled = transactions.find((t) => key(t.createdAt) !== today.format('YYYY-MM-DD') && t.cashAmount > 0);
  if (cancelled) {
    cancelled.status = 'cancelled';
    cancelled.cancelReason = 'Customer withdrew before handover — wrong purity entered';
    addCash(cancelled.branchId, dayjs(cancelled.createdAt).add(30, 'minute').toISOString(), 'in', 'payout_reversal', cancelled.cashAmount, 'Bill cancelled', cancelled.billNo, managerOf(cancelled.branchId));
  }

  // open and cancelled estimates
  const openPlan = [
    { d: 6, b: 'br-1', status: 'open' },
    { d: 6, b: 'br-2', status: 'open' },
    { d: 5, b: 'br-1', status: 'open' },
    { d: 4, b: 'br-3', status: 'open' },
    { d: 3, b: 'br-2', status: 'cancelled' },
    { d: 1, b: 'br-1', status: 'cancelled' },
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
    { d: 6, follow: 0, status: 'open' },
    { d: 6, follow: 2, status: 'open' },
    { d: 5, follow: 1, status: 'open' },
    { d: 4, follow: 0, status: 'open' },
    { d: 3, follow: 3, status: 'open' },
    { d: 2, follow: 1, status: 'open' },
    { d: 1, follow: null, status: 'closed' },
    { d: 0, follow: null, status: 'closed' },
  ];
  const enquiryCustomers = customers.filter((c) => c.enquiryOnly);
  enquiryPlan.forEach((p, i) => {
    const c = enquiryCustomers[i % enquiryCustomers.length];
    const createdAt = at(p.d, 12, int(0, 59));
    const by = managerOf(c.branchId);
    const intake = { ornamentType: ENQUIRY_GOLD[i % ENQUIRY_GOLD.length][0], grossWeight: ENQUIRY_GOLD[i % ENQUIRY_GOLD.length][1], pieces: ENQUIRY_GOLD[i % ENQUIRY_GOLD.length][2], walkInType: 'Direct', photos: [] };
    const visitId = `v-${visits.length + 1}`;
    visits.push({ id: visitId, branchId: c.branchId, customerId: c.id, broughtGold: false, outcome: 'enquiry', intake, createdAt, createdBy: by });
    const closed = p.status === 'closed';
    enquiries.push({
      id: `enq-${i + 1}`,
      enqNo: enqNo(c.branchId),
      branchId: c.branchId,
      customerId: c.id,
      note: ENQUIRY_NOTES[i % ENQUIRY_NOTES.length],
      intake,
      visitId,
      estimateId: null,
      followUpDate: p.follow === null ? null : dayjs(createdAt).add(p.follow, 'day').format('YYYY-MM-DD'),
      status: p.status,
      outcome: closed ? (i % 2 ? 'Not interested' : 'Sold with us') : null,
      closedAt: closed ? dayjs(createdAt).add(3, 'hour').toISOString() : null,
      closedBy: closed ? by : null,
      createdAt,
      createdBy: by,
    });
  });

  // ---------------------------------------------------------------- renewals
  const renewals = [];
  const recoveries = [];
  const renewalPlan = [
    { d: 6, b: 'br-1', payoff: 185000, status: 'pending' },
    { d: 6, b: 'br-2', payoff: 92000, status: 'pending' },
    { d: 6, b: 'br-2', payoff: 64000, status: 'approved' },
    { d: 4, b: 'br-1', payoff: 120000, status: 'closed' },
    { d: 3, b: 'br-3', payoff: 240000, status: 'rejected' },
    { d: 6, b: 'br-3', payoff: 150000, status: 'in_recovery' },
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

  // Carry cash day to day: each register opens with the previous day's closing count. If the locker runs low,
  // head office sends cash in the morning. Closed registers count exactly their computed balance.
  for (const b of branches) {
    let prev = null;
    for (const reg of registers.filter((g) => g.branchId === b.id).sort((x, y) => x.date.localeCompare(y.date))) {
      if (prev?.closingCounted != null) reg.opening = prev.closingCounted;
      if (prev && reg.opening < 800000) {
        const topUp = Math.ceil((1000000 - reg.opening) / 50000) * 50000;
        addCash(b.id, dayjs(reg.openedAt).add(10, 'minute').toISOString(), 'in', 'cash_received', topUp, 'Cash sent by head office', '', managerOf(b.id));
      }
      if (reg.closedAt) {
        const entries = cash.filter((e) => e.branchId === reg.branchId && e.date === reg.date);
        reg.closingCounted = round2(entries.reduce((t, e) => t + (e.kind === 'in' ? e.amount : -e.amount), reg.opening));
      }
      prev = reg;
    }
  }

  // ------------------------------------------------------------------ leads
  const leadPlan = [
    ['new', 6], ['new', 6], ['new', 5], ['contacted', 5], ['contacted', 4], ['hot', 6], ['hot', 4],
    ['warm', 5], ['warm', 3], ['warm', 2], ['cold', 1], ['cold', 0], ['appointment', 6], ['appointment', 5],
    ['visited', 4], ['converted', 3], ['converted', 1], ['lost', 0],
  ];
  const leads = leadPlan.map(([status, d], i) => {
    const branchId = branchPlan[i % 4];
    const staff = users.filter((u) => u.branchId === branchId);
    const createdAt = at(d, int(10, 17), int(0, 59));
    return {
      id: `ld-${i + 1}`,
      branchId,
      name: `${pick(FIRST)} ${pick(['Rao', 'Naidu', 'Kumar', 'Devi', 'Reddy', 'Babu'])}`,
      mobile: mobile(),
      source: pick(['Google', 'Facebook / Instagram', 'Referral', 'Tele-calling', 'Pamphlet', 'Walk-in']),
      status,
      assignedTo: r() < 0.7 ? pick(staff).id : null,
      appointmentAt: status === 'appointment' ? dayjs(createdAt).add(d === TODAY ? 0 : 1, 'day').hour(d === TODAY ? 17 : 11).minute(0).second(0).toISOString() : null,
      notes: status === 'lost' ? 'Sold to another buyer' : '',
      customerId: null,
      createdAt,
      updatedAt: dayjs(createdAt).add(int(1, 20), 'hour').isAfter(now) ? createdAt : dayjs(createdAt).add(int(1, 20), 'hour').toISOString(),
    };
  });

  // ------------------------------------------------------------- attendance
  const attendance = [];
  for (const u of users.filter((x) => x.role !== 'admin')) {
    for (let d = TODAY; d >= 0; d--) {
      const day = now.subtract(d, 'day');
      if (day.day() === 0) continue;
      if (d === TODAY && u.id === 'u-1') continue; // demo: Pendurthi manager hasn't signed in yet
      const signIn = at(d, 9, int(15, 50));
      if (d === TODAY && dayjs(signIn).isAfter(today)) continue;
      attendance.push({
        id: `att-${attendance.length + 1}`,
        userId: u.id,
        branchId: u.branchId,
        date: key(signIn),
        signIn,
        signOut: d === TODAY ? null : at(d, 18, int(10, 59)),
        note: '',
      });
    }
  }

  // --------------------------------------------------------------- messages
  const messages = [
    { id: 'm-1', fromBranchId: null, toBranchId: 'all', fromUserId: 'u-admin', subject: 'Gold rate updated for today', body: `Today's 24K cash rate is ₹12,100/g and IMPS rate is ₹12,180/g. Please quote only these rates.`, createdAt: at(TODAY, 9, 5), readBy: ['u-2'] },
    { id: 'm-2', fromBranchId: 'br-2', toBranchId: null, fromUserId: 'u-2', subject: 'Cash top-up needed', body: 'Expecting two large walk-ins tomorrow. Please arrange an additional ₹5,00,000 for the Gajuwaka branch.', createdAt: at(TODAY, 8, 40), readBy: [] },
    { id: 'm-3', fromBranchId: 'br-1', toBranchId: 'br-2', fromUserId: 'u-1', subject: 'Customer referred to your branch', body: 'A customer from Kurmannapalem will visit your branch tomorrow morning. Details are in the customer list.', createdAt: at(TODAY, 8, 20), readBy: ['u-2'] },
    { id: 'm-4', fromBranchId: null, toBranchId: 'all', fromUserId: 'u-admin', subject: 'KYC reminder', body: 'PAN is mandatory for any bill above ₹2,00,000. Bills without PAN will not be approved.', createdAt: at(TODAY, 8, 0), readBy: ['u-1', 'u-2', 'u-3'] },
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
