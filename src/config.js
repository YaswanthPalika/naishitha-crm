export const BRAND = {
  name: 'Naishitha Gold',
  short: 'NG',
  tagline: 'Branch operations',
};

/** Company details printed on invoices. */
export const COMPANY = {
  name: 'Naishitha Gold',
  tagline: 'Gold buyers',
  website: 'crm.naishithagold.com',
  email: 'naishithagold@gmail.com',
  phone: '8019708019',
  gstin: '37DVZPB0249F1ZD',
  stateCode: '37',
  stateName: 'Andhra Pradesh',
  hsn: '7108',
  /** Intra-state supply: GST is split equally into CGST and SGST. */
  gstSplit: [
    { label: 'CGST', share: 0.5 },
    { label: 'SGST', share: 0.5 },
  ],
};

export const PURITY_GRADES = [
  { value: '99.9', label: '24K · 99.9%' },
  { value: '91.6', label: '22K · 91.6%' },
  { value: '83.3', label: '20K · 83.3%' },
  { value: '75', label: '18K · 75.0%' },
];

export const ORNAMENT_TYPES = [
  'Chain', 'Necklace', 'Haram (long necklace)', 'Lakshmi Haram', 'Kasu Malai (coin necklace)',
  'Manga Malai (mango necklace)', 'Rani Haram', 'Attigai / Addigai (choker)', 'Mugappu Chain',
  'Thali / Mangalsutra', 'Thali Chain', 'Karugamani (black-bead chain)', 'Pendant / Dollar',
  'Bangles (Valayal)', 'Kada', 'Bracelet', 'Ring (Modiram)', 'Vanki (armlet)', 'Jimikki / Jhumka',
  'Stud / Kammal', 'Maattal (ear chain)', 'Nose pin', 'Anklet (Kolusu)', 'Waist belt (Oddiyanam)',
  'Coin', 'Biscuit / Bar', 'Other',
];

/** Karat → purity % used in the assessment table. */
export const KARATS = [
  { value: '24', label: '24K', purity: 99.9 },
  { value: '22', label: '22K', purity: 91.67 },
  { value: '20', label: '20K', purity: 83.33 },
  { value: '18', label: '18K', purity: 75 },
];

export const TESTING_METHODS = ['Touchstone', 'XRF machine', 'Acid test', 'Hallmark (BIS)'];

export const GST_PCT = 3;

/**
 * Bill numbers: series / branch short name + financial year / running number, e.g.
 * GST bill "NSG/PND26/01", non-GST bill "NSG01/PND26/01". Each series counts separately per branch and year.
 */
export const BILL_SERIES = { gst: 'NSG', nonGst: 'NSG01' };
export const billPrefix = (shortCode, gst, yy) => `${gst ? BILL_SERIES.gst : BILL_SERIES.nonGst}/${shortCode}${yy}/`;

/** Gold in pledge: loan-to-value verdicts (exposure ÷ gold value). */
export const LTV_BANDS = [
  { max: 70, label: 'Safe', color: 'green' },
  { max: 80, label: 'Caution', color: 'orange' },
  { max: Infinity, label: 'Risky', color: 'red' },
];

/**
 * Gold in pledge: what happens after approval. `by` says who marks the step:
 * 'admin' = head office only, 'branch' = branch manager (head office can always step in).
 */
export const PLEDGE_STAGES = [
  { key: 'approved', label: 'Approved', by: 'admin' },
  { key: 'wired', label: 'Release wired', by: 'branch', hint: 'Release amount sent to the pledge institution' },
  { key: 'sent', label: 'Executive sent', by: 'branch', hint: 'Executive goes to collect the gold' },
  { key: 'rechecked', label: 'Gold re-checked', by: 'branch', hint: 'Ornaments weighed and tested at the branch; enter the balance to pay the customer' },
  { key: 'closed', label: 'Balance paid & closed', by: 'admin', hint: 'Head office closes the pledge; the bill is generated with the release and the balance' },
];

/** Index of the last finished step (older records may still say 'balance'). */
export const pledgeStageIndex = (sale) => {
  const key = sale?.pledgeStage === 'balance' ? 'rechecked' : sale?.pledgeStage ?? 'approved';
  return Math.max(0, PLEDGE_STAGES.findIndex((st) => st.key === key));
};

/** The step a pledge is waiting for, or null when it is closed. */
export const nextPledgeStage = (sale) => PLEDGE_STAGES[pledgeStageIndex(sale) + 1] ?? null;

/** Sale (gold purchase) approval workflow. */
export const SALE_STATUS = {
  draft: { label: 'Draft', color: 'gray' },
  pending: { label: 'Awaiting approval', color: 'yellow' },
  approved: { label: 'Approved', color: 'green' },
  rejected: { label: 'Rejected', color: 'red' },
  billed: { label: 'Billed', color: 'blue' },
};

/**
 * KYC documents collected for a sale. `required` must be uploaded before submitting.
 * `hidden` documents are switched off for now (video KYC is planned for the next phase).
 */
export const KYC_DOCS_ALL = [
  { key: 'customerPhoto', label: 'Customer photo', kind: 'photo', required: true },
  { key: 'videoKyc', label: 'Video KYC', kind: 'video', hidden: true },
  { key: 'govtId', label: 'Government ID (Aadhaar / PAN)', kind: 'photo' },
  { key: 'bankProof', label: 'Bank proof (passbook / cheque)', kind: 'photo' },
];
export const KYC_DOCS = KYC_DOCS_ALL.filter((d) => !d.hidden);


export const LEAD_SOURCES = [
  'Walk-in', 'Referral', 'Google', 'Facebook / Instagram', 'Newspaper',
  'Hoarding / Banner', 'Pamphlet', 'Tele-calling', 'Existing customer', 'Other',
];

export const RELATIONS = ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other'];

export const ID_TYPES = [
  { value: 'aadhaar', label: 'Aadhaar card' },
  { value: 'pan', label: 'PAN card' },
  { value: 'voter', label: 'Voter ID' },
  { value: 'dl', label: 'Driving licence' },
  { value: 'passport', label: 'Passport' },
];
export const idTypeLabel = (v) => ID_TYPES.find((t) => t.value === v)?.label ?? '—';

export const PAYOUT_MODES = [
  { value: 'cash', label: 'Cash only' },
  { value: 'cash_account', label: 'Cash + account' },
  { value: 'account', label: 'Account only' },
];
export const payoutLabel = (v) => PAYOUT_MODES.find((p) => p.value === v)?.label ?? v;

export const TXN_TYPES = {
  gold_in_hand: 'Gold in hand',
  pledge_release: 'Pledge release',
};

/** Walk-in: how the gold is held when the customer arrives. */
export const TXN_MODELS = [
  { value: 'gold_in_hand', label: 'Gold in hand', description: 'Customer brings gold to sell directly' },
  { value: 'pledge_release', label: 'Gold in pledge', description: 'Gold is pledged with a bank/NBFC; we release it' },
];

export const HALLMARK_OPTIONS = [
  { value: 'all', label: 'All hallmarked (BIS)' },
  { value: 'partial', label: 'Some hallmarked' },
  { value: 'none', label: 'Not hallmarked' },
  { value: 'unknown', label: 'Not sure' },
];

export const WALKIN_TYPES = ['Direct', 'Call center'];

export const NO_GOLD_REASONS = [
  'Price mismatch', 'Changed mind', 'Forgot to bring gold', 'Quality issue',
  'Documentation missing', 'No-show visit', 'Went to competitor', 'Other',
];

export const LEAD_STATUSES = [
  { value: 'new', label: 'New', color: 'blue' },
  { value: 'contacted', label: 'Contacted', color: 'cyan' },
  { value: 'hot', label: 'Hot', color: 'red' },
  { value: 'warm', label: 'Warm', color: 'orange' },
  { value: 'cold', label: 'Cold', color: 'gray' },
  { value: 'appointment', label: 'Appointment set', color: 'violet' },
  { value: 'visited', label: 'Visited', color: 'teal' },
  { value: 'converted', label: 'Converted', color: 'green' },
  { value: 'lost', label: 'Lost', color: 'dark' },
];
export const leadStatus = (v) => LEAD_STATUSES.find((s) => s.value === v) ?? LEAD_STATUSES[0];

export const ESTIMATE_STATUS = {
  open: { label: 'Open', color: 'blue' },
  converted: { label: 'Converted', color: 'green' },
  cancelled: { label: 'Cancelled', color: 'gray' },
};

export const RENEWAL_STATUS = {
  pending: { label: 'Awaiting approval', color: 'yellow' },
  approved: { label: 'Funded', color: 'blue' },
  rejected: { label: 'Rejected', color: 'gray' },
  closed: { label: 'Closed', color: 'green' },
  in_recovery: { label: 'In recovery', color: 'red' },
};

export const RECOVERY_STATUS = {
  open: { label: 'Open', color: 'red' },
  partial: { label: 'Partly recovered', color: 'orange' },
  recovered: { label: 'Recovered', color: 'green' },
  written_off: { label: 'Written off', color: 'gray' },
};

export const RECOVERY_PATHS = [
  { value: 'cash', label: 'Cash repayment' },
  { value: 'gold_sale', label: 'Gold sale' },
  { value: 'legal', label: 'Legal' },
  { value: 'other', label: 'Other' },
];

export const CASH_CATEGORIES = {
  payout: { label: 'Gold payout', manual: false },
  payout_reversal: { label: 'Payout reversal', manual: false },
  renewal_funding: { label: 'Renewal funding', manual: false },
  renewal_repayment: { label: 'Renewal repayment', manual: false },
  recovery: { label: 'Recovery', manual: false },
  cash_received: { label: 'Cash received from head office', manual: true, kind: 'in' },
  expense: { label: 'Expense', manual: true, kind: 'out' },
  bank_deposit: { label: 'Bank deposit', manual: true, kind: 'out' },
  other_in: { label: 'Other (in)', manual: true, kind: 'in' },
  other_out: { label: 'Other (out)', manual: true, kind: 'out' },
};

export const ROLE_LABEL = {
  admin: 'Super admin',
  gst_admin: 'Admin (GST bills)',
  manager: 'Branch manager',
};

/** Role labels as `viewer` may see them: only the super admin knows there are two kinds of admin. */
export function roleLabels(viewer) {
  const superViewer = viewer?.role === 'admin' && !viewer?.gstOnly;
  return superViewer ? ROLE_LABEL : { gst_admin: 'Admin', manager: 'Branch manager' };
}
export const roleLabel = (u, viewer) => (u?.hidden ? 'Head office' : roleLabels(viewer)[roleOf(u)] ?? (u?.role === 'admin' ? 'Admin' : 'Branch manager'));

/**
 * Role key for labels and forms. The GST admin is stored as role 'admin' with `gstOnly: true`:
 * same powers as the super admin, but only GST bills are shown to them.
 */
export const roleOf = (u) => (u?.role === 'admin' && u?.gstOnly ? 'gst_admin' : u?.role);

/** Transactions above this need PAN on file. */
export const PAN_THRESHOLD = 200000;
export const DEFAULT_RENEWAL_INTEREST = 2;
