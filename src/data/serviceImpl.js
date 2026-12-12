// Business operations. Each function validates its input, enforces the
// business rules, and writes through api.js. Errors are thrown with
// messages that are safe to show to the user.

import dayjs from 'dayjs';
import { all, find, insert, update, remove, sleep } from './api';
import { resetDatabase } from './db';
import { rateForDay, registerSummary, kycComplete, rateLockedIn } from './selectors';
import { computeLine, totals } from '../lib/calc';
import { fyYear, todayKey, round2, inr } from '../lib/format';
import { isMobile, isPan, isGstin, isIfsc } from '../lib/validators';
import { PAN_THRESHOLD, CASH_CATEGORIES, KYC_DOCS, billPrefix, nextPledgeStage } from '../config';
import { blankPledge, blankRow, isBlankRow, rowAmount, rowError, rowNet, saleSummary } from '../lib/saleCalc';

const nowIso = () => new Date().toISOString();

/** Throws a user-facing error. `field` (optional) tells the screen which input to highlight. */
function fail(message, field) {
  const err = new Error(message);
  err.userFacing = true; // the server passes these messages on; anything else becomes a generic error
  if (field) err.field = field;
  throw err;
}

function requireRole(user, ...roles) {
  if (!user || !roles.includes(user.role)) fail('You do not have permission to do this.');
}

function requireBranchAccess(user, branchId) {
  if (!branchId) fail('Select a branch first.');
  if (user.role !== 'admin' && user.branchId !== branchId) fail('You can only work on your own branch.');
  const branch = find('branches', branchId);
  if (!branch) fail('Branch not found.');
  if (!branch.active) fail(`${branch.name} branch is inactive.`);
  return branch;
}

function nextNumber(collection, field, prefix, pad = 4) {
  const max = all(collection)
    .map((r) => r[field])
    .filter((v) => v?.startsWith(prefix))
    .map((v) => parseInt(v.slice(prefix.length), 10))
    .filter(Number.isFinite)
    .reduce((m, n) => Math.max(m, n), 0);
  return `${prefix}${String(max + 1).padStart(pad, '0')}`;
}

/** Next bill number for a branch: GST and non-GST bills have their own series (see BILL_SERIES). */
function nextBillNo(branch, gst) {
  const short = branch.shortCode || branch.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  return nextNumber('transactions', 'billNo', billPrefix(short, gst, fyYear()), 2);
}

/** Writes one line to the audit log. Never throws: logging must not block the action itself. */
function audit(user, action, entity, refId, description, extra = {}) {
  try {
    insert('audit', {
      at: nowIso(),
      userId: user?.id ?? null,
      userName: user?.name ?? 'System',
      action,
      entity,
      refId: refId ?? null,
      description,
      ...extra,
    });
  } catch {
    /* ignore */
  }
}

function requireNotBlacklisted(customer) {
  if (customer?.blacklisted) fail(`${customer.name} is blacklisted${customer.blacklistReason ? ` (${customer.blacklistReason})` : ''}. Contact head office.`);
}

function nextCustomerCode() {
  const max = all('customers')
    .map((c) => parseInt(c.code.replace('CUST-', ''), 10))
    .filter(Number.isFinite)
    .reduce((m, n) => Math.max(m, n), 0);
  return `CUST-${String(max + 1).padStart(5, '0')}`;
}

function todaysRates() {
  const rate = rateForDay(all('rates'), todayKey());
  if (!rate) fail("Today's gold rate has not been set. Ask head office to set it in Settings.");
  return rate;
}

function addCashEntry({ branchId, kind, category, amount, note, ref }, user) {
  return insert('cash', {
    branchId,
    date: todayKey(),
    kind,
    category,
    amount: round2(amount),
    note: note ?? '',
    ref: ref ?? '',
    createdAt: nowIso(),
    createdBy: user.id,
  });
}

function requireOpenRegister(branchId) {
  const summary = registerSummary(all('registers'), all('cash'), branchId, todayKey());
  if (!summary.register) fail("Today's cash register is not open for this branch. Open it from Funds first.");
  if (summary.register.closedAt) fail("Today's cash register is already closed.");
  return summary;
}

function requireCash(branchId, amount) {
  const summary = requireOpenRegister(branchId);
  if (amount > summary.balance + 0.001) {
    fail(`Not enough cash in the register. Available: ${inr(summary.balance)}, needed: ${inr(amount)}.`);
  }
  return summary;
}

function touchLeadByMobile(branchId, mobile, status, customerId) {
  const lead = all('leads').find((l) => l.mobile === mobile && !['converted', 'lost'].includes(l.status));
  if (lead) update('leads', lead.id, { status, customerId: customerId ?? lead.customerId, updatedAt: nowIso() });
  return lead;
}

// ------------------------------------------------------------------ auth

export async function login(username, password) {
  await sleep(300);
  const user = all('users').find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (!user || user.password !== password) fail('Incorrect username or password.');
  if (!user.active) fail('This account has been deactivated. Contact head office.');
  if (user.branchId) {
    const branch = find('branches', user.branchId);
    if (!branch?.active) fail('Your branch is currently inactive. Contact head office.');
  }
  update('users', user.id, { lastLoginAt: nowIso() });
  audit(user, 'login', 'users', user.id, `Signed in as ${user.username}`);
  return user;
}

export async function changePassword(user, current, next) {
  await sleep();
  const u = find('users', user.id);
  if (u?.role !== 'admin') fail('Only head office can change passwords.');
  if (u.password !== current) fail('Current password is incorrect.');
  if (next.length < 8) fail('New password must be at least 8 characters.');
  update('users', user.id, { password: next });
}

// -------------------------------------------------------------- branches

function validateBranch(data, id) {
  const code = data.code.trim().toUpperCase();
  const shortCode = String(data.shortCode ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(shortCode)) fail('Short name must be exactly 3 letters (e.g. PND).', 'shortCode');
  if (all('branches').some((b) => b.shortCode === shortCode && b.id !== id)) fail(`Short name ${shortCode} is already used by another branch.`, 'shortCode');
  const current = id ? find('branches', id) : null;
  if (current?.shortCode && current.shortCode !== shortCode && all('transactions').some((t) => t.branchId === id)) {
    fail('The short name is part of this branch\'s bill numbers, so it cannot change once bills exist.', 'shortCode');
  }
  if (!/^[A-Z0-9]{3,8}$/.test(code)) fail('Branch code must be 3–8 letters or digits.');
  if (!data.name.trim()) fail('Branch name is required.');
  if (all('branches').some((b) => b.code === code && b.id !== id)) fail(`Branch code ${code} is already used.`);
  if (all('branches').some((b) => b.name.toLowerCase() === data.name.trim().toLowerCase() && b.id !== id)) fail('A branch with this name already exists.');
  if (data.gstin && !isGstin(String(data.gstin).trim().toUpperCase())) fail('Branch GSTIN is not valid.');
  return { ...data, code, shortCode, name: data.name.trim() };
}

export async function createBranch(data, user) {
  requireRole(user, 'admin');
  await sleep();
  const clean = validateBranch(data);
  if (data.manager?.username) {
    // Validate the manager first so we never create a branch without its manager.
    validateUser({ ...data.manager, role: 'manager', branchId: 'new' });
    if (!data.manager.password || data.manager.password.length < 8) fail('Manager password must be at least 8 characters.');
  }
  const branch = insert('branches', {
    code: clean.code,
    shortCode: clean.shortCode,
    name: clean.name,
    address: clean.address.trim(),
    city: clean.city.trim(),
    state: (clean.state ?? '').trim(),
    gstin: (clean.gstin ?? '').trim().toUpperCase(),
    phone: clean.phone.trim(),
    active: true,
    createdAt: nowIso(),
  });
  audit(user, 'branch_created', 'branches', branch.id, `Branch ${branch.name} (${branch.code}) created`);
  if (data.manager?.username) {
    await createUser({ ...data.manager, role: 'manager', branchId: branch.id }, user);
  }
  return branch;
}

export async function updateBranch(id, data, user) {
  requireRole(user, 'admin');
  await sleep();
  const clean = validateBranch(data, id);
  audit(user, 'branch_updated', 'branches', id, `Branch ${clean.name} (${clean.code}) updated`);
  return update('branches', id, {
    code: clean.code,
    shortCode: clean.shortCode,
    name: clean.name,
    address: clean.address.trim(),
    city: clean.city.trim(),
    state: (clean.state ?? '').trim(),
    gstin: (clean.gstin ?? '').trim().toUpperCase(),
    phone: clean.phone.trim(),
  });
}

export async function setBranchActive(id, active, user) {
  requireRole(user, 'admin');
  await sleep();
  const b = update('branches', id, { active });
  audit(user, 'branch_status', 'branches', id, `Branch ${b.name} ${active ? 'activated' : 'deactivated'}`);
  return b;
}

// ----------------------------------------------------------------- users

/** The form's role 'gst_admin' is stored as role 'admin' with gstOnly. */
function roleInput(data) {
  const gstOnly = data.role === 'gst_admin';
  return { role: gstOnly ? 'admin' : data.role, gstOnly };
}

/** A GST admin can't create, edit or become a super admin. */
function guardSuperAdmin(user, next, target = null) {
  if (!user.gstOnly) return;
  const isSuper = (u) => u.role === 'admin' && !u.gstOnly;
  if (isSuper(next) || (target && isSuper(target))) fail('You cannot make this change.');
}

function validateUser(data, id) {
  const username = data.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) fail('Username must be 3–30 characters: letters, digits, dot, dash or underscore.');
  if (all('users').some((u) => u.username === username && u.id !== id)) fail(`Username "${username}" is already taken.`);
  if (!data.name.trim()) fail('Name is required.');
  if (roleInput(data).role !== 'admin' && !data.branchId) fail('Branch is required for branch users.');
  if (data.phone && !isMobile(data.phone)) fail('Enter a valid 10-digit phone number.');
  return username;
}

/** Employee details kept on a user. Everything is optional; only the last 4 digits of Aadhaar are stored. */
function userProfile(data, id) {
  const text = (v) => String(v ?? '').trim();
  const day = (v) => (v ? dayjs(v).format('YYYY-MM-DD') : null);
  const email = text(data.email).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid email address.', 'email');
  const salary = data.monthlySalary === '' || data.monthlySalary == null ? null : Number(data.monthlySalary);
  if (salary != null && !(salary >= 0)) fail('Salary cannot be negative.', 'monthlySalary');
  const joinDate = day(data.joinDate);
  if (joinDate && joinDate > todayKey()) fail('Join date cannot be in the future.', 'joinDate');
  const dateOfBirth = day(data.dateOfBirth);
  if (dateOfBirth && dateOfBirth >= todayKey()) fail('Date of birth must be in the past.', 'dateOfBirth');
  const emergency = { name: text(data.emergencyContact?.name), phone: text(data.emergencyContact?.phone) };
  if (emergency.phone && !isMobile(emergency.phone)) fail('Enter a valid 10-digit emergency contact number.', 'emergencyContact.phone');
  const aadhaarLast4 = text(data.aadhaarLast4);
  if (aadhaarLast4 && !/^\d{4}$/.test(aadhaarLast4)) fail('Enter only the last 4 digits of Aadhaar.', 'aadhaarLast4');
  const rating = data.performanceRating ? Number(data.performanceRating) : null;
  if (rating != null && !(rating >= 1 && rating <= 5)) fail('Rating must be between 1 and 5.', 'performanceRating');
  const bank = data.salaryBank ?? {};
  const salaryBank = data.salaryMode === 'bank' ? { bankName: text(bank.bankName), accountNo: text(bank.accountNo).replace(/\s/g, ''), ifsc: text(bank.ifsc).toUpperCase() } : null;
  if (salaryBank?.ifsc && !isIfsc(salaryBank.ifsc)) fail('Enter a valid IFSC code.', 'salaryBank.ifsc');
  let employeeCode = text(data.employeeCode).toUpperCase();
  if (!employeeCode) {
    const max = all('users').reduce((m, u) => Math.max(m, Number(/^EMP-(\d+)$/.exec(u.employeeCode ?? '')?.[1] ?? 0)), 0);
    employeeCode = `EMP-${String(max + 1).padStart(4, '0')}`;
  }
  if (all('users').some((u) => u.id !== id && u.employeeCode === employeeCode)) fail(`Employee code ${employeeCode} is already used.`, 'employeeCode');
  return {
    employeeCode,
    designation: text(data.designation),
    joinDate,
    dateOfBirth,
    email,
    address: text(data.address),
    monthlySalary: salary,
    salaryMode: data.salaryMode === 'bank' ? 'bank' : data.salaryMode === 'cash' ? 'cash' : null,
    salaryBank,
    emergencyContact: emergency.name || emergency.phone ? emergency : null,
    aadhaarLast4,
    notes: text(data.notes),
    performanceRating: rating,
    performanceNote: text(data.performanceNote),
  };
}

export async function createUser(data, user) {
  requireRole(user, 'admin');
  await sleep();
  const username = validateUser(data);
  if (!data.password || data.password.length < 8) fail('Password must be at least 8 characters.');
  const r = roleInput(data);
  guardSuperAdmin(user, r);
  const profile = userProfile(data);
  audit(user, 'user_created', 'users', null, `User ${username} created (${data.role})`);
  return insert('users', {
    name: data.name.trim(),
    username,
    password: data.password,
    role: r.role,
    gstOnly: r.gstOnly,
    branchId: r.role === 'admin' ? null : data.branchId,
    phone: data.phone ?? '',
    ...profile,
    active: true,
    createdAt: nowIso(),
  });
}

export async function updateUser(id, data, user) {
  requireRole(user, 'admin');
  await sleep();
  const username = validateUser(data, id);
  const r = roleInput(data);
  const target = find('users', id);
  if (id === user.id && (r.role !== user.role || r.gstOnly !== !!user.gstOnly)) fail('You cannot change your own role.');
  guardSuperAdmin(user, r, target);
  const patch = {
    name: data.name.trim(),
    username,
    role: r.role,
    gstOnly: r.gstOnly,
    branchId: r.role === 'admin' ? null : data.branchId,
    phone: data.phone ?? '',
    ...userProfile(data, id),
  };
  const ratingChanged = (target?.performanceRating ?? null) !== patch.performanceRating;
  if (data.password) {
    if (data.password.length < 8) fail('Password must be at least 8 characters.');
    patch.password = data.password;
  }
  audit(user, 'user_updated', 'users', id, `User ${username} updated${data.password ? ' (password changed)' : ''}${ratingChanged ? ` (rating ${patch.performanceRating ?? 'cleared'})` : ''}`);
  return update('users', id, patch);
}

export async function setUserActive(id, active, user) {
  requireRole(user, 'admin');
  if (id === user.id) fail('You cannot deactivate your own account.');
  guardSuperAdmin(user, {}, find('users', id));
  await sleep();
  const u = update('users', id, { active });
  audit(user, 'user_status', 'users', id, `User ${u.username} ${active ? 'activated' : 'deactivated'}`);
  return u;
}

// ----------------------------------------------------------------- rates

/** A day's rate is locked once any bill, estimate or sale has been made that day. */
export function rateLocked(date) {
  return rateLockedIn({ transactions: all('transactions'), estimates: all('estimates'), sales: all('sales') }, date);
}

export async function setTodaysRates({ cash, imps, silver, reason = '' }, user) {
  return setRateForDate({ date: todayKey(), cash, imps, silver, reason }, user);
}

/** Sets (or corrects) the rate for any past day or today. */
export async function setRateForDate({ date, cash, imps, silver, reason = '' }, user) {
  requireRole(user, 'admin');
  await sleep();
  if (!date || !dayjs(date).isValid()) fail('Pick a date.');
  if (date > todayKey()) fail('The rate cannot be set for a future date.');
  cash = Number(cash);
  imps = Number(imps) || cash;
  silver = Number(silver);
  if (!(cash > 0) || !(imps > 0) || !(silver > 0)) fail('All rates must be greater than zero.');
  const existing = all('rates').find((r) => r.date === date);
  const changed = existing && (existing.cash !== round2(cash) || existing.imps !== round2(imps) || existing.silver !== round2(silver));
  // One row per date (date is unique). The first setter and time stay; later edits fill updatedBy/updatedAt,
  // count the changes and keep the previous values. Every change is also in the audit log.
  const values = { cash: round2(cash), imps: round2(imps), silver: round2(silver) };
  const at = nowIso();
  const row = existing
    ? update('rates', existing.id, {
        ...values,
        updatedBy: user.id,
        updatedAt: at,
        reason: String(reason).trim(),
        changeCount: (existing.changeCount ?? 0) + (changed ? 1 : 0),
        previous: changed ? { cash: existing.cash, imps: existing.imps, silver: existing.silver } : existing.previous ?? null,
      })
    : insert('rates', { date, ...values, setBy: user.id, createdAt: at, updatedBy: user.id, updatedAt: at, reason: String(reason).trim(), changeCount: 0, previous: null });
  const data = values;
  audit(user, existing ? 'rate_changed' : 'rate_set', 'rates', row.id,
    existing ? `24K rate for ${date} changed ${inr(existing.cash)} → ${inr(data.cash)}${data.reason ? ` · ${data.reason}` : ''}` : `24K rate for ${date} set to ${inr(data.cash)}`,
    existing ? { oldValue: String(existing.cash), newValue: String(data.cash) } : { newValue: String(data.cash) });
  return row;
}

// ------------------------------------------------------------- customers

function cleanCustomer(data) {
  const c = {
    name: data.name.trim(),
    mobile: data.mobile.trim(),
    altMobile: (data.altMobile ?? '').trim(),
    area: (data.area ?? '').trim(),
    city: (data.city ?? '').trim(),
    state: (data.state ?? '').trim(),
    leadSource: data.leadSource ?? '',
    payoutMode: data.payoutMode ?? 'cash',
    idType: data.idType || null,
    idNumber: (data.idNumber ?? '').trim().toUpperCase(),
    pan: (data.pan ?? '').trim().toUpperCase(),
    aadhaarLast4: (data.aadhaarLast4 ?? '').trim(),
    gstin: (data.gstin ?? '').trim().toUpperCase(),
    nominee: data.nominee?.name?.trim()
      ? { name: data.nominee.name.trim(), relation: data.nominee.relation ?? '', phone: (data.nominee.phone ?? '').trim() }
      : null,
  };
  if (data.bank !== undefined) {
    c.bank = data.bank?.accountNo?.trim()
      ? {
          holder: data.bank.holder.trim(),
          bankName: data.bank.bankName.trim(),
          accountNo: data.bank.accountNo.trim(),
          ifsc: data.bank.ifsc.trim().toUpperCase(),
        }
      : null;
  }
  if (c.name.length < 2) fail('Full name is required.');
  if (!isMobile(c.mobile)) fail('Enter a valid 10-digit mobile number.');
  if (c.altMobile && !isMobile(c.altMobile)) fail('Alternate mobile is not a valid number.');
  if (c.altMobile && c.altMobile === c.mobile) fail('Alternate mobile must be different from the primary mobile.');
  if (c.pan && !isPan(c.pan)) fail('PAN must look like ABCDE1234F.');
  if (c.aadhaarLast4 && !/^\d{4}$/.test(c.aadhaarLast4)) fail('Aadhaar must be exactly the last 4 digits.');
  if (c.gstin && !isGstin(c.gstin)) fail('GSTIN is not valid.');
  if (c.nominee && c.nominee.name.toLowerCase() === c.name.toLowerCase()) fail('Nominee cannot be the customer themself.');
  if (c.nominee?.phone && !isMobile(c.nominee.phone)) fail('Nominee phone is not a valid number.');
  if (c.bank) {
    if (!c.bank.holder || !c.bank.bankName) fail('Account holder and bank name are required.');
    if (!/^\d{9,18}$/.test(c.bank.accountNo)) fail('Account number must be 9–18 digits.');
    if (!isIfsc(c.bank.ifsc)) fail('IFSC must look like SBIN0001234.');
  }
  return c;
}

export async function findCustomersByMobile(mobile) {
  await sleep();
  return all('customers').filter((c) => c.mobile === mobile || c.altMobile === mobile);
}

export async function updateCustomer(id, data, user) {
  await sleep();
  const existing = find('customers', id);
  if (!existing) fail('Customer not found.');
  // Any branch may update a visiting customer's details; the home branch never changes here.
  if (!user) fail('Not signed in.');
  const clean = cleanCustomer({ ...existing, ...data });
  if (all('customers').some((c) => c.id !== id && c.mobile === clean.mobile)) fail('Another customer already uses this mobile number.');
  return update('customers', id, clean);
}

export async function setCustomerStatus(id, status, user) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const c = update('customers', id, { status });
  audit(user, 'customer_status', 'customers', id, `${c.name} marked ${status}`);
  return c;
}

/** `category` is one of BLACKLIST_CATEGORIES (pages/admin/Blacklist.jsx); older rows without one read as "other". */
export async function blacklistCustomer(id, reason, user, category = 'other') {
  requireRole(user, 'admin');
  await sleep();
  const c = find('customers', id);
  if (!c) fail('Customer not found.');
  if (c.blacklisted) fail(`${c.name} is already blacklisted.`);
  if (!category) fail('Select a reason for blacklisting.', 'category');
  const details = String(reason ?? '').trim(); // optional
  const row = update('customers', id, {
    blacklisted: true,
    blacklistCategory: category,
    blacklistReason: details,
    blacklistedAt: nowIso(),
    blacklistedBy: user.id,
  });
  audit(user, 'blacklist', 'customers', id, `${c.name} (${c.mobile}) blacklisted · ${category}${details ? ` · ${details}` : ''}`, { category });
  return row;
}

export async function removeFromBlacklist(id, user, reason = '') {
  requireRole(user, 'admin');
  await sleep();
  const c = find('customers', id);
  if (!c) fail('Customer not found.');
  const row = update('customers', id, { blacklisted: false, blacklistCategory: null, blacklistReason: '', blacklistedAt: null, blacklistedBy: null });
  const why = String(reason ?? '').trim();
  audit(user, 'unblacklist', 'customers', id, `${c.name} (${c.mobile}) removed from blacklist${why ? ` · ${why}` : ''}`);
  return row;
}

/**
 * Logs a walk-in. Creates the customer if new (or updates details if existing),
 * records the visit, and for no-gold visits creates an enquiry + warm lead.
 */
export async function saveWalkIn(
  { branchId, customerId, details, broughtGold, intent = broughtGold ? 'sale' : 'enquiry', txnModel = null, intake = null, noGoldReason = '', noGoldNote = '', enquiryNote, followUpDate, slip = null },
  user,
) {
  requireBranchAccess(user, branchId);
  await sleep();
  const clean = cleanCustomer(details);
  // KYC is needed to buy gold; a quick estimate slip or an enquiry can be logged without it.
  if (intent === 'sale' && !(clean.idType && clean.idNumber)) fail('ID type and ID number are required to proceed to sale.');
  if (intent === 'sale' && !broughtGold) fail('A sale needs the customer to bring gold.');
  if (intake?.grossWeight != null && intake.grossWeight !== '' && !(Number(intake.grossWeight) > 0)) fail('Gross weight must be more than 0.');
  // With `slip` the estimate is made here; without it the walk-in page hands over to the Estimates page.
  if (intent === 'slip' && slip && !(Number(slip.gross) > 0)) fail('Enter the gross weight for the estimate slip.');
  const slipRates = intent === 'slip' && slip ? todaysRates() : null;

  let customer;
  if (customerId) {
    const existing = find('customers', customerId);
    if (!existing) fail('Customer not found.');
    if (intent === 'sale') requireNotBlacklisted(existing);
    if (existing.status === 'inactive') fail('This customer is marked inactive. A manager must reactivate them first.');
    if (all('customers').some((c) => c.id !== customerId && c.mobile === clean.mobile)) fail('Another customer already uses this mobile number.');
    customer = update('customers', customerId, { ...clean, lastVisitAt: nowIso() });
  } else {
    if (all('customers').some((c) => c.mobile === clean.mobile)) fail('A customer with this mobile already exists. Search the number again to load them.');
    customer = insert('customers', {
      ...clean,
      code: nextCustomerCode(),
      branchId,
      bank: null,
      status: 'active',
      createdAt: nowIso(),
      lastVisitAt: nowIso(),
    });
  }

  const visit = insert('visits', {
    branchId,
    customerId: customer.id,
    broughtGold,
    outcome: intent === 'sale' ? 'estimate' : intent === 'slip' ? 'slip' : 'enquiry',
    txnModel: broughtGold ? txnModel : null,
    // Gold details are kept for enquiries too (what the customer plans to bring).
    intake: intake
      ? {
          ornamentType: intake.ornamentType || null,
          grossWeight: intake.grossWeight === '' || intake.grossWeight == null ? null : Number(intake.grossWeight),
          pieces: intake.pieces === '' || intake.pieces == null ? null : Number(intake.pieces),
          hallmark: intake.hallmark || null,
          walkInType: intake.walkInType || 'Direct',
          remarks: (intake.remarks ?? '').trim(),
          photos: Array.isArray(intake.photos) ? intake.photos.slice(0, 8) : [],
        }
      : null,
    noGoldReason: broughtGold ? '' : noGoldReason || '',
    noGoldNote: broughtGold ? '' : (noGoldNote ?? '').trim(),
    createdAt: nowIso(),
    createdBy: user.id,
  });

  // Estimate slip: saved as a real estimate (shows on the Estimates page, printable, convertible once KYC is done).
  let estimate = null;
  if (intent === 'slip' && slip) {
    const line = computeLine({ ...slip, ornament: slip.ornament || intake?.ornamentType || 'Gold ornaments', gross: Number(slip.gross) || 0, pcs: Number(slip.pcs) || 1 }, slipRates);
    const branch = find('branches', branchId);
    estimate = insert('estimates', {
      estNo: nextNumber('estimates', 'estNo', `EST/${branch.code}/`),
      branchId,
      customerId: customer.id,
      items: [line],
      total: totals([line]).payable,
      txnModel: broughtGold ? txnModel : null,
      source: 'walk_in_slip',
      visitId: visit.id,
      status: 'open',
      transactionId: null,
      createdAt: nowIso(),
      createdBy: user.id,
    });
    update('visits', visit.id, { estimateId: estimate.id });
  }

  // A customer without gold is followed up: logging an enquiry, or giving them a slip, opens an enquiry.
  if (intent === 'enquiry' || (intent === 'slip' && !broughtGold)) {
    // Gold details stay in `intake` and the slip in `estimateId`; the note is only what staff typed.
    insert('enquiries', {
      enqNo: nextNumber('enquiries', 'enqNo', `ENQ/${find('branches', branchId).code}/`),
      branchId,
      customerId: customer.id,
      note: [noGoldReason, (enquiryNote ?? '').trim()].filter(Boolean).join(' · '),
      intake: visit.intake,
      outcome: null,
      visitId: visit.id,
      estimateId: estimate?.id ?? null,
      followUpDate: followUpDate || null,
      status: 'open',
      createdAt: nowIso(),
      createdBy: user.id,
    });
    const lead = touchLeadByMobile(branchId, customer.mobile, 'warm', customer.id);
    if (!lead) {
      insert('leads', {
        branchId,
        name: customer.name,
        mobile: customer.mobile,
        source: clean.leadSource || 'Walk-in',
        status: 'warm',
        assignedTo: null,
        appointmentAt: followUpDate ? dayjs(followUpDate).hour(11).toISOString() : null,
        notes: (enquiryNote ?? '').trim(),
        customerId: customer.id,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });
    }
  } else {
    touchLeadByMobile(branchId, customer.mobile, 'visited', customer.id);
  }
  return { ...customer, visitId: visit.id, estimate };
}

// ------------------------------------------------------------- estimates

export async function createEstimate({ branchId, customerId, lines, txnModel = null, source = null, visitId = null, enquiryId = null }, user) {
  requireBranchAccess(user, branchId);
  await sleep();
  const customer = find('customers', customerId);
  if (!customer) fail('Select a customer.');
  if (customer.status === 'inactive') fail('This customer is inactive.');
  requireNotBlacklisted(customer);
  if (!lines?.length) fail('Add at least one ornament.');
  const rates = todaysRates();
  const items = lines.map((l) => {
    if (!l.ornament) fail('Every line needs an ornament type.');
    if (!(l.gross > 0)) fail(`${l.ornament}: gross weight must be greater than zero.`);
    if (l.stone + l.dust >= l.gross) fail(`${l.ornament}: stone + dust cannot be more than gross weight.`);
    if (!(l.purity > 0 && l.purity <= 100)) fail(`${l.ornament}: purity must be between 0 and 100.`);
    if (l.marginPct < 0 || l.marginPct >= 100) fail(`${l.ornament}: margin must be between 0 and 99.`);
    return computeLine(l, rates);
  });
  const branch = find('branches', branchId);
  const est = insert('estimates', {
    estNo: nextNumber('estimates', 'estNo', `EST/${branch.code}/`),
    branchId,
    customerId,
    items,
    total: totals(items).payable,
    txnModel: txnModel || null,
    source: source || 'estimate',
    visitId: visitId || null,
    status: 'open',
    transactionId: null,
    createdAt: nowIso(),
    createdBy: user.id,
  });
  // Link the estimate back to the walk-in visit and any enquiry opened for it.
  if (visitId) {
    if (find('visits', visitId)) update('visits', visitId, { estimateId: est.id });
  }
  const enq = (enquiryId && find('enquiries', enquiryId)) || (visitId && all('enquiries').find((e) => e.visitId === visitId));
  if (enq) update('enquiries', enq.id, { estimateId: est.id });
  return est;
}

export async function cancelEstimate(id, user) {
  await sleep();
  const est = find('estimates', id);
  if (!est) fail('Estimate not found.');
  requireBranchAccess(user, est.branchId);
  if (est.status !== 'open') fail('Only open estimates can be cancelled.');
  return update('estimates', id, { status: 'cancelled' });
}

/** Converts an open estimate into a paid bill. */
export async function convertEstimate(id, { type, payoutMode, cashAmount, bank, pan }, user) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const est = find('estimates', id);
  if (!est) fail('Estimate not found.');
  requireBranchAccess(user, est.branchId);
  if (est.status !== 'open') fail('This estimate has already been converted or cancelled.');
  if (dayjs(est.createdAt).format('YYYY-MM-DD') !== todayKey()) fail("Estimates are valid only on the day they are issued. Create a fresh estimate at today's rate.");

  let customer = find('customers', est.customerId);
  if (pan && !customer.pan) customer = await updateCustomer(customer.id, { pan }, user);
  if (!kycComplete(customer)) fail('KYC is incomplete. Add ID type and number to the customer profile first.');
  if (est.total > PAN_THRESHOLD && !customer.pan) fail(`PAN is mandatory for bills above ${inr(PAN_THRESHOLD)}.`);

  const amount = est.total;
  let cashPart = payoutMode === 'cash' ? amount : payoutMode === 'account' ? 0 : round2(Number(cashAmount) || 0);
  if (payoutMode === 'cash_account' && (cashPart <= 0 || cashPart >= amount)) fail('For cash + account, the cash part must be more than zero and less than the total.');
  if (payoutMode !== 'cash') {
    if (bank?.accountNo) customer = await updateCustomer(customer.id, { bank }, user);
    if (!customer.bank) fail('Bank details are required for account payouts.');
  }
  if (cashPart > 0) requireCash(est.branchId, cashPart);

  const branch = find('branches', est.branchId);
  const t = totals(est.items);
  const txn = insert('transactions', {
    billNo: nextBillNo(branch, false),
    branchId: est.branchId,
    customerId: customer.id,
    estimateId: est.id,
    type,
    items: est.items,
    grossWeight: t.gross,
    netWeight: t.net,
    amount,
    payoutMode,
    cashAmount: cashPart,
    accountAmount: round2(amount - cashPart),
    status: 'paid',
    cancelReason: '',
    createdAt: nowIso(),
    createdBy: user.id,
  });
  update('estimates', est.id, { status: 'converted', transactionId: txn.id });
  if (cashPart > 0) {
    addCashEntry({ branchId: est.branchId, kind: 'out', category: 'payout', amount: cashPart, note: `Payout to ${customer.name}`, ref: txn.billNo }, user);
  }
  update('customers', customer.id, { lastVisitAt: nowIso() });
  touchLeadByMobile(est.branchId, customer.mobile, 'converted', customer.id);
  return txn;
}

export async function cancelTransaction(id, reason, user) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const txn = find('transactions', id);
  if (!txn) fail('Bill not found.');
  requireBranchAccess(user, txn.branchId);
  if (txn.status === 'cancelled') fail('This bill is already cancelled.');
  if (!reason?.trim()) fail('Give a reason for cancelling.');
  if (user.role !== 'admin' && dayjs(txn.createdAt).format('YYYY-MM-DD') !== todayKey()) fail('Only head office can cancel bills from previous days.');
  if (txn.cashAmount > 0) {
    requireOpenRegister(txn.branchId);
    addCashEntry({ branchId: txn.branchId, kind: 'in', category: 'payout_reversal', amount: txn.cashAmount, note: 'Bill cancelled — cash returned', ref: txn.billNo }, user);
  }
  audit(user, 'bill_cancelled', 'transactions', id, `Bill ${txn.billNo} cancelled · ${reason.trim()}`, { oldValue: 'paid', newValue: 'cancelled' });
  return update('transactions', id, { status: 'cancelled', cancelReason: reason.trim() });
}

// ----------------------------------------------------------------- leads

export async function saveLead(id, data, user) {
  await sleep();
  const branchId = data.branchId;
  requireBranchAccess(user, branchId);
  if (!data.name?.trim()) fail('Name is required.');
  if (!isMobile(data.mobile ?? '')) fail('Enter a valid 10-digit mobile number.');
  if (data.status === 'appointment' && !data.appointmentAt) fail('Pick the appointment date and time.');
  const dup = all('leads').find((l) => l.mobile === data.mobile && l.id !== id && !['converted', 'lost'].includes(l.status));
  if (dup) fail(`An active lead with this mobile already exists (${dup.name}).`);
  const patch = {
    branchId,
    name: data.name.trim(),
    mobile: data.mobile,
    source: data.source || 'Other',
    status: data.status,
    assignedTo: data.assignedTo || null,
    appointmentAt: data.status === 'appointment' ? data.appointmentAt : data.appointmentAt || null,
    notes: (data.notes ?? '').trim(),
    updatedAt: nowIso(),
  };
  if (id) return update('leads', id, patch);
  return insert('leads', { ...patch, customerId: null, createdAt: nowIso() });
}

export async function logLeadCall(id, user) {
  await sleep(50);
  const lead = find('leads', id);
  requireBranchAccess(user, lead.branchId);
  return update('leads', id, { status: lead.status === 'new' ? 'contacted' : lead.status, updatedAt: nowIso() });
}

// ------------------------------------------------------------- enquiries

export async function updateEnquiry(id, patch, user) {
  await sleep();
  const enq = find('enquiries', id);
  if (!enq) fail('Enquiry not found.');
  requireBranchAccess(user, enq.branchId);
  const next = { ...patch, updatedAt: nowIso(), updatedBy: user.id };
  if (patch.intake) {
    const g = patch.intake;
    if (g.grossWeight !== '' && g.grossWeight != null && !(Number(g.grossWeight) > 0)) fail('Gross weight must be more than zero.');
    next.intake = { ...enq.intake, ornamentType: g.ornamentType || null, grossWeight: Number(g.grossWeight) || null, pieces: Number(g.pieces) || null };
  }
  if (typeof patch.note === 'string') next.note = patch.note.trim();
  // Closing records how it ended; reopening clears that.
  if (patch.status === 'closed' && enq.status !== 'closed') {
    if (!patch.outcome) fail('Pick how the enquiry ended.');
    Object.assign(next, { closedAt: nowIso(), closedBy: user.id });
  }
  if (patch.status === 'open') Object.assign(next, { outcome: null, closedAt: null, closedBy: null });
  return update('enquiries', id, next);
}

// -------------------------------------------------------------- renewals

export async function createRenewal({ branchId, customerId, payoff, interestPct, institution, goldDetails }, user) {
  requireBranchAccess(user, branchId);
  await sleep();
  const customer = find('customers', customerId);
  if (!customer) fail('Select a customer.');
  if (!kycComplete(customer)) fail('Customer KYC is incomplete. Update their profile first.');
  if (!(payoff > 0)) fail('Loan payoff amount must be greater than zero.');
  if (!(interestPct >= 0 && interestPct <= 10)) fail('Interest must be between 0% and 10%.');
  if (!institution?.trim()) fail('Enter the institution / loan source.');
  const branch = find('branches', branchId);
  return insert('renewals', {
    rnNo: nextNumber('renewals', 'rnNo', `RN/${branch.code}/`),
    branchId,
    customerId,
    payoff: round2(payoff),
    interestPct,
    interest: round2((payoff * interestPct) / 100),
    institution: institution.trim(),
    goldDetails: (goldDetails ?? '').trim(),
    status: 'pending',
    decisionNote: '',
    createdAt: nowIso(),
    createdBy: user.id,
    decidedAt: null,
    decidedBy: null,
  });
}

export async function decideRenewal(id, approve, note, user) {
  requireRole(user, 'admin');
  await sleep();
  const rn = find('renewals', id);
  if (!rn) fail('Renewal not found.');
  if (rn.status !== 'pending') fail('This renewal has already been decided.');
  if (approve) {
    requireCash(rn.branchId, rn.payoff);
    addCashEntry({ branchId: rn.branchId, kind: 'out', category: 'renewal_funding', amount: rn.payoff, note: `Loan payoff — ${rn.institution}`, ref: rn.rnNo }, user);
  } else if (!note?.trim()) {
    fail('Give a reason for rejecting.');
  }
  return update('renewals', id, { status: approve ? 'approved' : 'rejected', decisionNote: (note ?? '').trim(), decidedAt: nowIso(), decidedBy: user.id });
}

export async function closeRenewal(id, user) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const rn = find('renewals', id);
  if (!rn) fail('Renewal not found.');
  requireBranchAccess(user, rn.branchId);
  if (rn.status !== 'approved') fail('Only funded renewals can be closed.');
  requireOpenRegister(rn.branchId);
  addCashEntry({ branchId: rn.branchId, kind: 'in', category: 'renewal_repayment', amount: rn.payoff + rn.interest, note: 'Re-pledge inflow + interest', ref: rn.rnNo }, user);
  return update('renewals', id, { status: 'closed' });
}

export async function moveRenewalToRecovery(id, user) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const rn = find('renewals', id);
  if (!rn) fail('Renewal not found.');
  requireBranchAccess(user, rn.branchId);
  if (rn.status !== 'approved') fail('Only funded renewals can be moved to recovery.');
  update('renewals', id, { status: 'in_recovery' });
  return insert('recoveries', {
    branchId: rn.branchId,
    customerId: rn.customerId,
    source: `Renewal ${rn.rnNo}`,
    renewalId: rn.id,
    atRisk: round2(rn.payoff + rn.interest),
    recovered: 0,
    path: 'cash',
    status: 'open',
    assigneeId: user.role === 'admin' ? null : user.id,
    notes: '',
    createdAt: nowIso(),
  });
}

// -------------------------------------------------------------- recovery

export async function createRecovery({ branchId, customerId, atRisk, source, path, assigneeId, notes }, user) {
  requireRole(user, 'admin', 'manager');
  requireBranchAccess(user, branchId);
  await sleep();
  if (!find('customers', customerId)) fail('Select a customer.');
  if (!(atRisk > 0)) fail('Amount at risk must be greater than zero.');
  return insert('recoveries', {
    branchId,
    customerId,
    source: source?.trim() || 'Manual',
    renewalId: null,
    atRisk: round2(atRisk),
    recovered: 0,
    path: path || 'cash',
    status: 'open',
    assigneeId: assigneeId || null,
    notes: (notes ?? '').trim(),
    createdAt: nowIso(),
  });
}

export async function recordRecovery(id, amount, user) {
  await sleep();
  const rc = find('recoveries', id);
  if (!rc) fail('Case not found.');
  requireBranchAccess(user, rc.branchId);
  if (['recovered', 'written_off'].includes(rc.status)) fail('This case is already closed.');
  const outstanding = round2(rc.atRisk - rc.recovered);
  if (!(amount > 0)) fail('Amount must be greater than zero.');
  if (amount > outstanding + 0.001) fail(`Amount is more than the outstanding ${inr(outstanding)}.`);
  requireOpenRegister(rc.branchId);
  addCashEntry({ branchId: rc.branchId, kind: 'in', category: 'recovery', amount, note: 'Recovery received', ref: rc.source }, user);
  const recovered = round2(rc.recovered + amount);
  const done = recovered >= rc.atRisk - 0.001;
  if (done && rc.renewalId) update('renewals', rc.renewalId, { status: 'closed' });
  return update('recoveries', id, { recovered, status: done ? 'recovered' : 'partial' });
}

export async function updateRecovery(id, patch, user) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const rc = find('recoveries', id);
  if (!rc) fail('Case not found.');
  requireBranchAccess(user, rc.branchId);
  if (patch.status === 'written_off' && user.role !== 'admin') fail('Only head office can write off a case.');
  return update('recoveries', id, patch);
}

// ----------------------------------------------------------------- funds

export async function openRegister(branchId, opening, notes, user) {
  requireRole(user, 'admin', 'manager');
  requireBranchAccess(user, branchId);
  await sleep();
  if (!(opening >= 0)) fail('Opening cash cannot be negative.');
  const date = todayKey();
  if (all('registers').some((r) => r.branchId === branchId && r.date === date)) fail("Today's register is already open.");
  return insert('registers', {
    branchId,
    date,
    opening: round2(opening),
    notes: (notes ?? '').trim(),
    openedBy: user.id,
    openedAt: nowIso(),
    closedAt: null,
    closingCounted: null,
  });
}

/** Correct today's opening cash while the register is still open (it defaults to yesterday's closing). */
export async function updateOpening(branchId, opening, user) {
  requireRole(user, 'admin', 'manager');
  requireBranchAccess(user, branchId);
  await sleep();
  if (!(opening >= 0)) fail('Opening cash cannot be negative.');
  const reg = all('registers').find((r) => r.branchId === branchId && r.date === todayKey());
  if (!reg) fail("Today's register is not open yet.");
  if (reg.closedAt) fail("Today's register is already closed.");
  audit(user, 'register_opening', 'registers', reg.id, `Opening cash changed ${inr(reg.opening)} → ${inr(opening)}`);
  return update('registers', reg.id, { opening: round2(opening), openingEditedBy: user.id, openingEditedAt: nowIso() });
}

export async function addManualCash({ branchId, category, amount, note }, user) {
  requireRole(user, 'admin', 'manager');
  requireBranchAccess(user, branchId);
  await sleep();
  const cat = CASH_CATEGORIES[category];
  if (!cat?.manual) fail('Pick a category.');
  if (!(amount > 0)) fail('Amount must be greater than zero.');
  if (!note?.trim()) fail('Add a short note so the entry can be audited.');
  if (cat.kind === 'out') requireCash(branchId, amount);
  else requireOpenRegister(branchId);
  return addCashEntry({ branchId, kind: cat.kind, category, amount, note: note.trim() }, user);
}

export async function closeRegister(branchId, counted, user) {
  requireRole(user, 'admin', 'manager');
  requireBranchAccess(user, branchId);
  await sleep();
  const summary = requireOpenRegister(branchId);
  if (!(counted >= 0)) fail('Enter the counted cash.');
  const variance = round2(counted - summary.balance);
  update('registers', summary.register.id, { closedAt: nowIso(), closedBy: user.id, closingCounted: round2(counted) });
  return { variance };
}

// ------------------------------------------------------------ attendance

export async function signIn(user, note) {
  await sleep();
  const date = todayKey();
  const open = all('attendance').find((a) => a.userId === user.id && a.date === date && !a.signOut);
  if (open) fail('You are already signed in.');
  return insert('attendance', { userId: user.id, branchId: user.branchId, date, signIn: nowIso(), signOut: null, note: (note ?? '').trim() });
}

export async function signOut(user) {
  await sleep();
  const date = todayKey();
  const open = all('attendance').find((a) => a.userId === user.id && a.date === date && !a.signOut);
  if (!open) fail('You are not signed in.');
  return update('attendance', open.id, { signOut: nowIso() });
}

// -------------------------------------------------------------- mailbox

export async function sendMessage({ to, subject, body }, user) {
  await sleep();
  if (!subject?.trim()) fail('Subject is required.');
  if (!body?.trim()) fail('Message is required.');
  const toBranchId = to === 'ho' ? null : to;
  if (user.role !== 'admin' && toBranchId === 'all') fail('Only head office can message all branches.');
  if (toBranchId && toBranchId === user.branchId) fail('You cannot send a message to your own branch.');
  if (user.role === 'admin' && to === 'ho') fail('Pick a branch to send to.');
  return insert('messages', {
    fromBranchId: user.branchId,
    toBranchId,
    fromUserId: user.id,
    subject: subject.trim(),
    body: body.trim(),
    createdAt: nowIso(),
    readBy: [user.id],
  });
}

export async function markMessageRead(id, user) {
  const m = find('messages', id);
  if (!m || m.readBy.includes(user.id)) return m;
  return update('messages', id, { readBy: [...m.readBy, user.id] });
}

// ---------------------------------------------------------------- admin

export async function resetDemoData(user) {
  requireRole(user, 'admin');
  await sleep(400);
  resetDatabase();
}

// ------------------------------------------------------------------ sales
// A gold purchase started from the walk-in screen: assessment → payment → KYC →
// head-office approval → final bill.

const EDITABLE_SALE = ['draft', 'rejected'];

function cleanSaleInput(data) {
  const items = (data.items ?? []).filter((r) => !isBlankRow(r));
  return {
    items: items.map((r) => ({
      key: r.key,
      ornament: r.ornament,
      pcs: Number(r.pcs) || 1,
      gross: Number(r.gross) || 0,
      stone: Number(r.stone) || 0,
      karat: r.karat,
      purity: Number(r.purity) || 0,
      test: r.test || '',
      rate: Number(r.rate) || 0,
    })),
    photos: Array.isArray(data.photos) ? data.photos : [],
    payoutMode: data.payoutMode || 'cash',
    cashPart: data.payoutMode === 'cash_account' ? round2(Number(data.cashPart) || 0) : null,
    bank: {
      holder: (data.bank?.holder ?? '').trim(),
      relation: data.bank?.relation || 'Self',
      accountNo: (data.bank?.accountNo ?? '').replace(/\s/g, ''),
      ifsc: (data.bank?.ifsc ?? '').trim().toUpperCase(),
      bankName: (data.bank?.bankName ?? '').trim(),
      branchName: (data.bank?.branchName ?? '').trim(),
      location: (data.bank?.location ?? '').trim(),
    },
    marginAmount: round2(Math.max(0, Number(data.marginAmount) || 0)),
    gstWithheld: Boolean(data.gstWithheld),
    override: data.override?.amount ? { amount: round2(Number(data.override.amount)), reason: (data.override.reason ?? '').trim() } : null,
    docs: Object.fromEntries(KYC_DOCS.map((d) => [d.key, Array.isArray(data.docs?.[d.key]) ? data.docs[d.key] : []])),
    pledge: data.pledge
      ? {
          slipNo: (data.pledge.slipNo ?? '').trim(),
          institution: (data.pledge.institution ?? '').trim(),
          principal: round2(Number(data.pledge.principal) || 0),
          interest: round2(Number(data.pledge.interest) || 0),
          gross: Number(data.pledge.gross) || 0,
          karat: data.pledge.karat ?? null,
          purity: Number(data.pledge.purity) || 0,
        }
      : null,
  };
}

/** For pledges the release is paid either fully in cash or fully by transfer to an account. */
function pledgePayout(clean, payable) {
  const mode = clean.payoutMode === 'cash' ? 'cash' : 'account';
  return { payoutMode: mode, cashPart: null, pledge: { ...clean.pledge, cashWithExec: mode === 'cash' ? payable : 0 } };
}

export async function createSale({ branchId, customerId, visitId, txnModel, gross, pcs, photos, payoutMode }, user) {
  requireBranchAccess(user, branchId);
  await sleep();
  const customer = find('customers', customerId);
  if (!customer) fail('Customer not found.');
  requireNotBlacklisted(customer);
  const rate = todaysRates().cash;
  const branch = find('branches', branchId);
  const first = blankRow(rate, { gross: Number(gross) > 0 ? Number(gross) : '', pcs: Number(pcs) > 0 ? Number(pcs) : 1 });
  return insert('sales', {
    ref: nextNumber('sales', 'ref', `SR/${branch.code}/`),
    branchId,
    customerId,
    visitId: visitId ?? null,
    txnModel: txnModel || 'gold_in_hand',
    rate24: rate,
    items: txnModel === 'pledge_release' ? [blankRow(rate)] : [first],
    photos: photos ?? [],
    payoutMode: payoutMode || 'cash',
    cashPart: null,
    bank: { holder: customer.name, relation: 'Self', accountNo: customer.bank?.accountNo ?? '', ifsc: customer.bank?.ifsc ?? '', bankName: customer.bank?.bankName ?? '', branchName: customer.bank?.branch ?? '', location: '' },
    marginAmount: 0,
    gstWithheld: false,
    override: null,
    docs: Object.fromEntries(KYC_DOCS.map((d) => [d.key, []])),
    pledge: txnModel === 'pledge_release' ? blankPledge({ gross: Number(gross) > 0 ? Number(gross) : '' }) : null,
    pledgeStage: null,
    status: 'draft',
    approvedAmount: null,
    decisionNote: '',
    transactionId: null,
    createdAt: nowIso(),
    createdBy: user.id,
    updatedAt: nowIso(),
  });
}

function loadEditableSale(id, user) {
  const sale = find('sales', id);
  if (!sale) fail('Sale not found.');
  requireBranchAccess(user, sale.branchId);
  if (!EDITABLE_SALE.includes(sale.status)) fail('This sale has been sent for approval and can no longer be changed.');
  return sale;
}

/** Switching gold in hand ↔ gold in pledge on a draft: starts the sale details over for the new model. */
export async function changeSaleModel(id, txnModel, user) {
  const sale = loadEditableSale(id, user);
  await sleep();
  if (sale.txnModel === txnModel) return sale;
  const fresh = {
    txnModel,
    items: [blankRow(sale.rate24)],
    photos: [],
    payoutMode: 'cash',
    cashPart: null,
    marginAmount: 0,
    gstWithheld: false,
    override: null,
    pledge: txnModel === 'pledge_release' ? blankPledge() : null,
  };
  return update('sales', id, { ...fresh, totals: saleSummary({ ...fresh, rate24: sale.rate24 }), updatedAt: nowIso() });
}

/** Deletes a sale that was never sent for approval (used when a walk-in is started again). */
export async function discardSale(id, user) {
  loadEditableSale(id, user);
  await sleep();
  remove('sales', id);
}

export async function saveSale(id, data, user) {
  loadEditableSale(id, user);
  await sleep();
  const sale = find('sales', id);
  const clean = cleanSaleInput(data);
  const ctx = { ...clean, txnModel: sale.txnModel, rate24: sale.rate24 };
  if (sale.txnModel === 'pledge_release') Object.assign(clean, pledgePayout(clean, saleSummary(ctx).payable));
  return update('sales', id, { ...clean, totals: saleSummary(ctx), updatedAt: nowIso() });
}

export async function submitSale(id, data, user) {
  const sale = loadEditableSale(id, user);
  await sleep();
  const clean = cleanSaleInput(data);
  const isPledge = sale.txnModel === 'pledge_release';
  if (isPledge) {
    const p = clean.pledge ?? {};
    if (!p.slipNo) fail('Enter the pledge slip / loan account number.', 'pledge.slipNo');
    if (!(p.principal > 0)) fail('Enter the principal on the pledge slip.', 'pledge.principal');
    if (!(p.gross > 0)) fail('Enter the total gross weight from the pledge slip.', 'pledge.gross');
    if (!(p.purity > 0 && p.purity <= 100)) fail('Purity must be between 1 and 100%.', 'pledge.purity');
  } else if (!clean.items.length) fail('Add at least one ornament.', 'items.0');
  clean.items.forEach((r, i) => {
    const err = rowError(r, { priced: !isPledge });
    if (err) fail(`Ornament row ${i + 1}: ${err}.`, `items.${i}`);
  });
  const sum = saleSummary({ ...clean, txnModel: sale.txnModel, rate24: sale.rate24 });
  if (isPledge) {
    Object.assign(clean, pledgePayout(clean, sum.payable));
  }
  if (!(sum.offer > 0)) fail(isPledge ? 'The release amount must be more than zero.' : 'The final offer must be more than zero.', isPledge ? 'pledge.principal' : 'items.0');
  if (clean.override && !(clean.override.amount > 0)) fail('Enter the override amount.', 'override.amount');
  if (clean.override && !clean.override.reason) fail('Give a reason for the override request.', 'override.reason');
  if (!clean.photos.length) fail(isPledge ? 'Upload the pledge / estimate slip photo.' : 'Add at least one gold photo.', 'photos');

  const customer = find('customers', sale.customerId);
  if (!kycComplete(customer)) fail('Customer KYC is incomplete. Add ID type and ID number in the KYC card above.', 'customer.idNumber');
  if (Math.max(sum.offer, clean.override?.amount ?? 0) > PAN_THRESHOLD && !customer.pan) fail(`PAN is mandatory above ${inr(PAN_THRESHOLD)}. Add it in the KYC card above.`, 'customer.pan');

  const account = clean.payoutMode !== 'cash';
  if (account) {
    const b = clean.bank;
    if (!b.holder || !b.accountNo || !b.ifsc || !b.bankName) fail('Fill in the payout bank account (holder, account number, IFSC, bank).', !b.holder ? 'bank.holder' : !b.accountNo ? 'bank.accountNo' : !b.ifsc ? 'bank.ifsc' : 'bank.bankName');
    if (!/^\d{9,18}$/.test(b.accountNo)) fail('Account number must be 9–18 digits.', 'bank.accountNo');
    if (!isIfsc(b.ifsc)) fail('IFSC must look like SBIN0001234.', 'bank.ifsc');
  }
  if (!isPledge && clean.payoutMode === 'cash_account' && !(clean.cashPart > 0 && clean.cashPart < sum.payable)) fail('For cash + account, the cash part must be more than zero and less than what the customer receives.', 'cashPart');
  for (const d of KYC_DOCS) {
    if (d.required && !clean.docs[d.key]?.length) fail(`Upload the ${d.label.toLowerCase()}.`, `docs.${d.key}`);
  }

  audit(user, 'sale_submitted', 'sales', id, `Sale ${sale.ref} sent for approval · ${inr(sum.offer)}`, { oldValue: sale.status, newValue: 'pending' });
  return update('sales', id, {
    ...clean,
    totals: sum,
    status: 'pending',
    approvedAmount: null,
    decisionNote: '',
    submittedAt: nowIso(),
    submittedBy: user.id,
    updatedAt: nowIso(),
  });
}

/** Head office approves (optionally with an amended final amount) or rejects. */
export async function decideSale(id, { approve, amount, note }, user) {
  requireRole(user, 'admin');
  await sleep();
  const sale = find('sales', id);
  if (!sale) fail('Sale not found.');
  if (sale.status !== 'pending') fail('This sale is not waiting for approval.');
  if (!approve) {
    if (!note?.trim()) fail('Give a reason so the branch knows what to fix.');
    audit(user, 'sale_rejected', 'sales', id, `Sale ${sale.ref} rejected · ${note.trim()}`, { oldValue: 'pending', newValue: 'rejected' });
    return update('sales', id, { status: 'rejected', decisionNote: note.trim(), decidedAt: nowIso(), decidedBy: user.id });
  }
  const approved = round2(Number(amount) || 0);
  if (!(approved > 0)) fail('Approved amount must be more than zero.');
  const totalsAfter = saleSummary({ ...sale, approvedAmount: approved });
  if (sale.payoutMode === 'cash_account' && !(sale.cashPart < totalsAfter.payable)) fail('The approved amount is lower than the cash part. Reject and ask the branch to adjust it.');
  audit(user, 'sale_approved', 'sales', id, `Sale ${sale.ref} approved for ${inr(approved)}`, { oldValue: 'pending', newValue: 'approved' });
  return update('sales', id, {
    status: 'approved',
    pledgeStage: sale.txnModel === 'pledge_release' ? 'approved' : null,
    approvedAmount: approved,
    totals: totalsAfter,
    decisionNote: (note ?? '').trim(),
    decidedAt: nowIso(),
    decidedBy: user.id,
  });
}

/** Branch generates the final bill once approved. Cash is paid out of the register. */
export async function billSale(id, user, payment = null) {
  requireRole(user, 'admin', 'manager');
  await sleep();
  const sale = find('sales', id);
  if (!sale) fail('Sale not found.');
  requireBranchAccess(user, sale.branchId);
  if (sale.status !== 'approved') fail('Only approved sales can be billed.');
  const sum = saleSummary(sale);
  const isPledge = sale.txnModel === 'pledge_release';
  // Pledge: the payout mode covers both the release and the balance (all cash from the branch register,
  // or all by bank transfer), so the register / Funds see every rupee paid out in cash.
  const cashPart = sale.payoutMode === 'cash' ? sum.payable : sale.payoutMode === 'account' ? 0 : round2(sale.cashPart);
  // Paid by head office (payment recorded in Approvals) → the branch cash register isn't touched.
  const byHeadOffice = !!payment;
  if (cashPart > 0 && !byHeadOffice) requireCash(sale.branchId, cashPart);

  const customer = find('customers', sale.customerId);
  if (sale.payoutMode !== 'cash' && sale.bank?.accountNo) {
    update('customers', customer.id, {
      bank: { holder: sale.bank.holder, accountNo: sale.bank.accountNo, ifsc: sale.bank.ifsc, bankName: sale.bank.bankName, branch: sale.bank.branchName },
    });
  }
  const branch = find('branches', sale.branchId);
  const items = sale.items.map((r) => {
    const net = rowNet(r);
    return { ornament: r.ornament, basis: 'cash', pcs: r.pcs, gross: r.gross, stone: r.stone, dust: 0, karat: r.karat ?? null, purity: r.purity, marginPct: 0, rate: round2(r.rate), net, payable: rowAmount(r), test: r.test };
  });
  const txn = insert('transactions', {
    billNo: nextBillNo(branch, sum.gst > 0),
    branchId: sale.branchId,
    customerId: customer.id,
    estimateId: null,
    saleId: sale.id,
    type: sale.txnModel,
    items,
    // A pledge without itemised ornaments still adds its slip weight to gold stock (inventory counts net weight).
    grossWeight: sum.gross > 0 ? sum.gross : sale.txnModel === 'pledge_release' ? Number(sale.pledge?.gross) || 0 : 0,
    netWeight: sum.net > 0 ? sum.net : sale.txnModel === 'pledge_release' ? Number(sale.pledge?.gross) || 0 : 0,
    calculatedAmount: sum.calculated,
    marginAmount: sum.margin,
    approvedAmount: sum.final,
    gstAmount: sum.gst,
    amount: sum.payable,
    payoutMode: sale.payoutMode,
    cashAmount: cashPart,
    accountAmount: round2(sum.payable - cashPart),
    ...(isPledge
      ? {
          releaseAmount: sum.release,
          releasePaid: sum.releasePaid,
          balanceAmount: sum.balance,
          balancePaid: sum.balancePaid,
          lender: sale.pledge?.institution ?? '',
          pledgeSlipNo: sale.pledge?.slipNo ?? '',
        }
      : {}),
    status: 'paid',
    cancelReason: '',
    payment: byHeadOffice
      ? { by: 'head_office', reference: payment.reference ?? '', note: payment.note ?? '', recordedAt: nowIso(), recordedBy: user.id }
      : { by: 'branch', reference: '', note: '', recordedAt: nowIso(), recordedBy: user.id },
    createdAt: nowIso(),
    createdBy: user.id,
  });
  if (cashPart > 0 && !byHeadOffice) {
    if (isPledge && sum.balancePaid > 0) {
      // Two lines in the register, so the branch can match each one: the lender, then the customer.
      addCashEntry({ branchId: sale.branchId, kind: 'out', category: 'payout', amount: sum.releasePaid, note: `Pledge release to ${sale.pledge?.institution || 'lender'} for ${customer.name}`, ref: txn.billNo }, user);
      addCashEntry({ branchId: sale.branchId, kind: 'out', category: 'payout', amount: sum.balancePaid, note: `Pledge balance to ${customer.name}`, ref: txn.billNo }, user);
    } else {
      addCashEntry({ branchId: sale.branchId, kind: 'out', category: 'payout', amount: cashPart, note: isPledge ? `Pledge release to ${sale.pledge?.institution || 'lender'} for ${customer.name}` : `Payout to ${customer.name}`, ref: txn.billNo }, user);
    }
  }
  update('customers', customer.id, { lastVisitAt: nowIso() });
  touchLeadByMobile(sale.branchId, customer.mobile, 'converted', customer.id);
  audit(user, 'bill_generated', 'transactions', txn.id, `Bill ${txn.billNo} generated for ${customer.name} · ${inr(txn.amount)}`, { newValue: 'paid' });
  return update('sales', id, { status: 'billed', transactionId: txn.id, billedAt: nowIso() });
}

/** Balance to the customer: a number ≥ 0 that, with GST withheld, still covers the GST. */
function cleanBalance(sale, value) {
  if (value === '' || value == null || !Number.isFinite(Number(value))) fail('Enter the balance amount paid to the customer (0 if none).', 'balance');
  const balance = round2(Number(value));
  if (balance < 0) fail('The balance cannot be less than zero.', 'balance');
  const sum = saleSummary({ ...sale, pledge: { ...sale.pledge, balance } });
  if (balance > 0 && sum.balancePaid < 0) fail(`The balance must be at least the GST withheld (${inr(sum.gst)}).`, 'balance');
  return balance;
}

/**
 * Gold in pledge: moves an approved pledge to its next step. The last step generates the bill.
 * "Gold re-checked" records the balance to pay the customer on top of the release ({ balance, balanceNote }).
 */
export async function advancePledgeStage(id, user, details = {}) {
  requireRole(user, 'admin', 'manager');
  const sale = find('sales', id);
  if (!sale) fail('Sale not found.');
  requireBranchAccess(user, sale.branchId);
  if (sale.txnModel !== 'pledge_release' || sale.status !== 'approved') fail('Only approved pledges can move forward.');
  const next = nextPledgeStage(sale);
  if (!next) fail('This pledge is already closed.');
  if (next.by === 'admin' && user.role !== 'admin') fail(`"${next.label}" is marked by head office.`);
  const d = details && typeof details === 'object' ? details : {};
  if (next.key === 'rechecked') {
    const balance = cleanBalance(sale, d.balance);
    const pledge = { ...sale.pledge, balance, balanceNote: String(d.balanceNote ?? '').trim().slice(0, 300), balanceBy: user.id, balanceAt: nowIso() };
    const totals = saleSummary({ ...sale, pledge });
    audit(user, 'pledge_balance', 'sales', id, `Pledge ${sale.ref}: gold re-checked, balance to customer ${inr(balance)} · total ${inr(totals.final)}`);
    await sleep();
    return update('sales', id, { pledge, totals, pledgeStage: next.key, [`stageAt_${next.key}`]: nowIso(), [`stageBy_${next.key}`]: user.id });
  }
  if (next.key === 'closed') {
    // One click: the bill is made from the release + the balance entered at the re-check.
    await billSale(id, user);
    return update('sales', id, { pledgeStage: 'closed', [`stageAt_${next.key}`]: nowIso(), [`stageBy_${next.key}`]: user.id });
  }
  await sleep();
  return update('sales', id, { pledgeStage: next.key, [`stageAt_${next.key}`]: nowIso(), [`stageBy_${next.key}`]: user.id });
}

/**
 * Head office, gold in hand: approve (if still pending) and record that the customer was paid,
 * in one step. This generates the bill, which then appears in Transactions.
 */
export async function approveAndRecordPayment(id, { amount, note, reference, paymentNote }, user) {
  requireRole(user, 'admin');
  const sale = find('sales', id);
  if (!sale) fail('Sale not found.');
  if (sale.txnModel === 'pledge_release') fail('Pledges are paid through the pledge progress steps.');
  // Check before approving, so a missing UTR never leaves the sale half done.
  if (sale.payoutMode !== 'cash' && !String(reference ?? '').trim()) fail('Enter the bank UTR / reference for the account transfer.', 'reference');
  if (sale.status === 'pending') await decideSale(id, { approve: true, amount, note }, user);
  else if (sale.status !== 'approved') fail('This sale is not waiting for approval or payment.');
  return billSale(id, user, { reference: String(reference ?? '').trim(), note: String(paymentNote ?? '').trim() });
}

// -------------------------------------------------------------- inventory
// Gold stock per branch = gold bought on paid bills − gold dispatched to the refinery.

export async function recordDispatch({ branchId, grams, refinery, reference, note }, user) {
  requireRole(user, 'admin');
  await sleep();
  const branch = find('branches', branchId);
  if (!branch) fail('Select a branch.', 'branchId');
  const g = Math.round((Number(grams) || 0) * 1000) / 1000;
  if (!(g > 0)) fail('Enter the weight sent, in grams.', 'grams');
  const bought = all('transactions').filter((t) => t.branchId === branchId && t.status === 'paid').reduce((x, t) => x + (t.netWeight || 0), 0);
  const sent = all('dispatches').filter((d) => d.branchId === branchId).reduce((x, d) => x + d.grams, 0);
  if (g > bought - sent + 0.0005) fail(`Only ${(bought - sent).toFixed(3)} g is in stock at ${branch.name}.`, 'grams');
  if (!String(refinery ?? '').trim()) fail('Enter the refinery / buyer name.', 'refinery');
  const row = insert('dispatches', {
    branchId,
    grams: g,
    refinery: refinery.trim(),
    reference: (reference ?? '').trim(),
    note: (note ?? '').trim(),
    createdAt: nowIso(),
    createdBy: user.id,
  });
  audit(user, 'gold_dispatched', 'dispatches', row.id, `${g.toFixed(3)} g sent from ${branch.name} to ${row.refinery}`);
  return row;
}

// ------------------------------------------------------------ bills (accounts)

/** Accounts marks a paid bill as checked and closed (reconciled). */
export async function closeBill(id, user) {
  requireRole(user, 'admin');
  await sleep();
  const txn = find('transactions', id);
  if (!txn) fail('Bill not found.');
  if (txn.status !== 'paid') fail('Only paid bills can be closed.');
  if (txn.closedAt) fail('This bill is already closed.');
  audit(user, 'bill_closed', 'transactions', id, `Bill ${txn.billNo} closed by accounts`);
  return update('transactions', id, { closedAt: nowIso(), closedBy: user.id });
}

// --------------------------------------------------------- ornament master

export async function saveOrnament(id, data, user) {
  requireRole(user, 'admin');
  await sleep();
  const name = String(data.name ?? '').trim();
  if (!name) fail('Enter the ornament name.', 'name');
  const rows = all('ornaments');
  if (rows.some((o) => o.name.toLowerCase() === name.toLowerCase() && o.id !== id)) fail(`"${name}" already exists.`, 'name');
  const code = String(data.code ?? '').trim() || String(rows.reduce((m, o) => Math.max(m, parseInt(o.code, 10) || 1000), 1000) + 1);
  if (rows.some((o) => o.code === code && o.id !== id)) fail(`Code ${code} is already used.`, 'code');
  const clean = { name, code, metal: data.metal || 'Gold', sort: Number(data.sort) || rows.length + 1, active: data.active !== false };
  audit(user, id ? 'ornament_updated' : 'ornament_added', 'ornaments', id, `Ornament ${name} (${code}) ${id ? 'updated' : 'added'}`);
  return id ? update('ornaments', id, clean) : insert('ornaments', clean);
}

// --------------------------------------------------------- company settings

export async function saveCompanySettings(data, user) {
  requireRole(user, 'admin');
  await sleep();
  if (!String(data.name ?? '').trim()) fail('Company name is required.', 'name');
  if (data.gstin && !isGstin(String(data.gstin).trim().toUpperCase())) fail('GSTIN is not valid.', 'gstin');
  if (data.phone && !/^\d{10,12}$/.test(String(data.phone).trim())) fail('Enter a valid phone number.', 'phone');
  const clean = {
    name: data.name.trim(),
    tagline: (data.tagline ?? '').trim(),
    gstin: (data.gstin ?? '').trim().toUpperCase(),
    stateCode: (data.stateCode ?? '').trim(),
    stateName: (data.stateName ?? '').trim(),
    address: (data.address ?? '').trim(),
    phone: (data.phone ?? '').trim(),
    email: (data.email ?? '').trim(),
    website: (data.website ?? '').trim(),
    hsn: (data.hsn ?? '').trim(),
  };
  const existing = find('settings', 'company');
  audit(user, 'settings_updated', 'settings', 'company', 'Company details updated');
  if (existing) return update('settings', 'company', clean);
  return insert('settings', { ...clean, id: 'company' });
}
