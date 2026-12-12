import { KARATS, idTypeLabel, payoutLabel } from '../config';
import { useCompany } from '../data/hooks';
import { fmtDate, maskAccount, maskId, rupeesInWords } from '../lib/format';
import { Logo } from './Logo';
import { rateShare } from '../lib/rates';
import { PhotoImg } from './Photo';

const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const g3 = (n) => Number(n || 0).toFixed(3);

const TERMS = [
  "Weight and purity were assessed in the customer's presence and mutually agreed.",
  'The gold rate applied at the time of this transaction is final and binding.',
  'This transaction is voluntary; the customer confirms no coercion or undue influence.',
  'Once completed, the transaction cannot be reversed. The company is not liable for later price changes.',
  "The customer's identity was verified as per KYC norms; a copy of the ID proof is kept on record.",
  'Disputes are subject to the jurisdiction of the courts in the city of the branch.',
  'Valid only when signed by the customer and an authorised signatory.',
  'The company does not buy counterfeit, stolen or adulterated gold; the seller is solely responsible for any misrepresentation.',
];

/** Shares the (internal) margin and GST across rows by value; the last row takes the rounding so totals match exactly. */
function allocate(items, totalValue, marginTotal, gstTotal) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const out = [];
  let mLeft = marginTotal;
  let gLeft = gstTotal;
  items.forEach((i, k) => {
    const last = k === items.length - 1;
    const share = totalValue > 0 ? i.value / totalValue : 0;
    const m = i.knownMargin != null ? i.knownMargin : last ? mLeft : r2(marginTotal * share);
    const g = last ? gLeft : r2(gstTotal * share);
    mLeft = r2(mLeft - m);
    gLeft = r2(gLeft - g);
    out.push({ ...i, margin: m, gst: g, final: r2(i.value - m - g) });
  });
  return out;
}

const karatOf = (i) => {
  if (i.karat) return `${i.karat}K`;
  const k = KARATS.reduce((best, x) => (Math.abs(x.purity - i.purity) < Math.abs(best.purity - i.purity) ? x : best), KARATS[0]);
  return Math.abs(k.purity - i.purity) <= 1.5 ? k.label : '—';
};

/** Table header cell: label on the first line, unit (or a blank line) on the second. */
function Th({ label, unit, className, style }) {
  return (
    <th className={className} style={style}>
      <span className="iv-th-label">{label}</span>
      <span className="iv-th-unit">{unit || '\u00a0'}</span>
    </th>
  );
}

function Row({ k, v, strong }) {
  return (
    <tr>
      <th>{k}</th>
      <td className={strong ? 'b' : undefined}>{v || '—'}</td>
    </tr>
  );
}

/** Purchase invoice for a bill. Becomes a TAX INVOICE (with GSTIN and CGST/SGST) when GST was withheld. */
export function Invoice({ doc, customer, branch, sale, by }) {
  const COMPANY = useCompany();
  const pledge = sale?.txnModel === 'pledge_release' ? sale.pledge : null;
  const gst = Number(doc.gstAmount) || 0;
  const withGst = gst > 0;
  const gross = doc.approvedAmount ?? doc.amount + gst;
  const photo = sale?.docs?.customerPhoto?.[0];
  // Bills made before karat was copied onto them: take it from the sale's matching row.
  const items = (doc.items ?? []).map((i, k) => (i.karat || !sale?.items?.[k]?.karat ? i : { ...i, karat: sale.items[k].karat }));
  const sum = (f) => items.reduce((s, i) => s + (Number(f(i)) || 0), 0);
  const tot = { pcs: sum((i) => i.pcs || 1), gross: sum((i) => i.gross), stone: sum((i) => (i.stone || 0) + (i.dust || 0)), net: sum((i) => i.net), amount: sum((i) => i.payable) };
  const bank = sale?.bank?.accountNo ? sale.bank : customer.bank;

  // Lines from the Estimates page carry their margin as a % (their "payable" is after margin):
  // rebuild the gold value so the margin can be shown on its own.
  const r2 = (n) => Math.round(n * 100) / 100;
  const fineOf = (i) => (i.net || 0) * (rateShare(i.purity || 0) / 100);
  const totalFine = items.reduce((t, i) => t + fineOf(i), 0);
  const lines = items.map((i, k) => {
    // Pledge lines have no price of their own: share the release amount by pure-gold weight.
    if (pledge) {
      const before = items.slice(0, k).reduce((t, x) => t + r2(gross * (totalFine ? fineOf(x) / totalFine : 0)), 0);
      const v = k === items.length - 1 ? r2(gross - before) : r2(gross * (totalFine ? fineOf(i) / totalFine : 0));
      return { ...i, value: v, rate: fineOf(i) > 0 ? v / fineOf(i) : 0, knownMargin: 0 };
    }
    // Lines from the Estimates page carry their margin as a % (their "payable" is after margin).
    const pct = Number(i.marginPct) || 0;
    if (doc.calculatedAmount == null && pct > 0) {
      const v = r2(fineOf(i) * (i.rate || 0));
      return { ...i, value: v, knownMargin: r2(v - (i.payable || 0)) };
    }
    return { ...i, value: i.payable || 0, knownMargin: null };
  });
  const linesValue = lines.reduce((t, i) => t + i.value, 0);

  // Money per ornament: value → less margin → less GST → net. Deductions are shared out in
  // proportion to each row's value; the last row takes the rounding paisa so rows add up exactly.
  // The margin is internal: it is never printed. Each row's gold value (and its rate) is shown
  // after the margin, so the invoice reads gold value − GST = amount paid.
  const value = pledge ? gross : doc.calculatedAmount ?? Math.round(linesValue * 100) / 100;
  const marginTotal = Math.round((value - gross) * 100) / 100; // includes any head office adjustment
  const showGst = withGst;
  const rows = allocate(lines, linesValue, marginTotal, gst).map((i) => {
    const shown = r2(i.value - i.margin);
    return { ...i, value: shown, rate: fineOf(i) > 0 ? shown / fineOf(i) : i.rate };
  });
  const address = [customer.area, customer.city, customer.state].filter(Boolean).join(', ');
  const branchLine = `${(branch?.name ?? '').trim()} branch`;
  const idText = customer.idType ? `${idTypeLabel(customer.idType)} · ${customer.idType === 'pan' ? customer.idNumber : maskId(customer.idNumber)}` : '';

  // Gold in pledge: the price is the release paid to the lender + the balance paid to the customer.
  // Bills made before the balance existed only have the release (the whole price).
  const lender = doc.lender || pledge?.institution || 'the lender';
  const release = doc.releaseAmount ?? gross;
  const balance = doc.balanceAmount ?? 0;
  const releasePaid = doc.releasePaid ?? (balance > 0 ? release : r2(release - gst));
  const balancePaid = doc.balancePaid ?? 0;
  let pledgeRows = [];
  let gold = null;
  if (pledge) {
    const uniq = (list) => [...new Set(list.filter(Boolean))];
    const karats = uniq(items.map(karatOf));
    const purities = uniq(items.map((i) => Number(i.purity || 0).toFixed(2)));
    gold = items.length
      ? {
          ornament: uniq(items.map((i) => i.ornament)).join(', '),
          pcs: tot.pcs,
          gross: tot.gross,
          stone: tot.stone,
          net: tot.net,
          karat: karats.length === 1 ? karats[0] : 'Mixed',
          purity: purities.length === 1 ? purities[0] : 'Mixed',
        }
      : {
          ornament: 'Pledged gold (as per slip)',
          pcs: null,
          gross: Number(pledge.gross) || 0,
          stone: 0,
          net: Number(pledge.gross) || 0,
          karat: pledge.karat ? `${pledge.karat}K` : '—',
          purity: Number(pledge.purity || 0).toFixed(2),
        };
    // The lender is paid in full, so withheld GST comes out of the balance (or the release when there is none).
    const gstOnBalance = balance > 0;
    pledgeRows = [
      { particular: 'Pledge release', note: `Paid to ${lender}`, gold, value: release, gst: gstOnBalance ? 0 : gst, final: releasePaid },
      ...(balance > 0 ? [{ particular: 'Balance amount', note: 'Paid to customer', gold: null, value: balance, gst, final: balancePaid }] : []),
    ];
  }

  return (
    <div className="iv">
      {doc.status === 'cancelled' && <div className="iv-stamp">CANCELLED</div>}

      {/* ── Letterhead: logo on the far left; name, tagline and contact centred on the page ─── */}
      <header className="iv-head">
        <Logo size={58} radius={0} />
        <div className="iv-head-text">
          <h1>{COMPANY.name}</h1>
          <div className="iv-tagline">{COMPANY.tagline}</div>
          <div className="iv-contact">
            {branchLine} · {COMPANY.phone} · {COMPANY.email}
          </div>
        </div>
        <div className="iv-head-date">
          <span>Date</span>
          <b>{fmtDate(doc.createdAt)}</b>
        </div>
      </header>

      {/* ── Title ─────────────── */}
      {/* Title in the middle, invoice number at the right on the same line, so the photo
          below can start level with "Type". */}
      <div className="iv-titleband iv-titlerow">
        <span aria-hidden="true" />
        <div className="iv-doctitle">{withGst ? 'Tax Invoice' : 'Invoice'}</div>
        <div className="iv-billno">
          <span>Invoice no.</span> <b className="mono">{doc.billNo}</b>
        </div>
      </div>

      {/* ── Customer and transaction: one plain block, details left, photo right ─── */}
      <section className="iv-parties">
        <table className="iv-kv">
          <tbody>
            <Row k="Branch" v={branch?.name} />
            {pledge && (
              <>
                <Row k="Pledge slip no." v={pledge.slipNo} strong />
                <Row k="Pledged with" v={pledge.institution} />
              </>
            )}
            <Row k="Name" v={customer.name} strong />
            <Row k="Mobile" v={customer.mobile} />
            <Row k="Address" v={address} />
            <Row k="ID proof" v={idText} />
            {customer.pan && !(customer.idType === 'pan' && customer.idNumber === customer.pan) && <Row k="PAN" v={customer.pan} />}
            <Row k="Place of supply" v={`${COMPANY.stateCode} – ${COMPANY.stateName}`} />
            {withGst && <Row k="GSTIN" v={COMPANY.gstin} strong />}
          </tbody>
        </table>
        {photo && <PhotoImg className="iv-photo" src={photo} alt="Customer" />}
      </section>

      {/* ── Pledge: one row for the release paid to the lender, one for the balance paid to the customer ─── */}
      {pledge && (
        <table className="iv-items">
          <thead>
            <tr>
              <Th label="Particulars" unit="" />
              <Th label="Gold ornament" unit="" />
              <Th className="r" label="Pcs" unit="" />
              <Th className="r" label="Gross wt" unit="g" />
              <Th className="r" label="Stone" unit="g" />
              <Th className="r" label="Net wt" unit="g" />
              <Th className="c" label="Karat" unit="" />
              <Th className="c" label="Purity" unit="%" />
              <Th className="r" label="Value" unit="₹" />
              {showGst && <Th className="r" label="GST 3%" unit="₹" />}
              <Th className="r" label="Amount" unit="₹" />
            </tr>
          </thead>
          <tbody>
            {pledgeRows.map((row) => (
              <tr key={row.particular}>
                <td>
                  <div className="b">{row.particular}</div>
                  <small>{row.note}</small>
                </td>
                {row.gold ? (
                  <>
                    <td>
                      <div className="b">{row.gold.ornament}</div>
                      <small>HSN {COMPANY.hsn}</small>
                    </td>
                    <td className="r">{row.gold.pcs ?? '—'}</td>
                    <td className="r">{g3(row.gold.gross)}</td>
                    <td className="r">{g3(row.gold.stone)}</td>
                    <td className="r b">{g3(row.gold.net)}</td>
                    <td className="c">{row.gold.karat}</td>
                    <td className="c">{row.gold.purity}</td>
                  </>
                ) : (
                  <>
                    <td><small>For the same gold, after the release</small></td>
                    <td className="r">—</td>
                    <td className="r">—</td>
                    <td className="r">—</td>
                    <td className="r">—</td>
                    <td className="c">—</td>
                    <td className="c">—</td>
                  </>
                )}
                <td className="r">{money(row.value)}</td>
                {showGst && <td className="r">{money(row.gst)}</td>}
                <td className="r b">{money(row.final)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total purchase price</td>
              <td className="r">{gold?.pcs ?? '—'}</td>
              <td className="r">{g3(gold?.gross)}</td>
              <td className="r">{g3(gold?.stone)}</td>
              <td className="r">{g3(gold?.net)}</td>
              <td colSpan={2} />
              <td className="r">{money(gross)}</td>
              {showGst && <td className="r">{money(gst)}</td>}
              <td className="r">{money(doc.amount)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {/* ── Items ─────────────────────────────── */}
      {!pledge && items.length > 0 && (
        <table className="iv-items">
          <thead>
            <tr>
              <Th className="c" style={{ width: 22 }} label="#" unit="" />
              <Th label="Gold ornament" unit="" />
              <Th className="r" label="Pcs" unit="" />
              <Th className="r" label="Gross wt" unit="g" />
              <Th className="r" label="Stone" unit="g" />
              <Th className="r" label="Net wt" unit="g" />
              <Th className="c" label="Karat" unit="" />
              <Th className="c" label="Purity" unit="%" />
              <Th className="r" label="Gold value" unit="₹" />
              {showGst && <Th className="r" label="GST 3%" unit="₹" />}
              <Th className="r" label="Amount" unit="₹" />
            </tr>
          </thead>
          <tbody>
            {rows.map((i, k) => (
              <tr key={k}>
                <td className="c">{k + 1}</td>
                <td>
                  <div className="b">{i.ornament}</div>
                  <small>HSN {COMPANY.hsn}</small>
                </td>
                <td className="r">{i.pcs || 1}</td>
                <td className="r">{g3(i.gross)}</td>
                <td className="r">{g3((i.stone || 0) + (i.dust || 0))}</td>
                <td className="r b">{g3(i.net)}</td>
                <td className="c">{karatOf(i)}</td>
                <td className="c">{Number(i.purity || 0).toFixed(2)}</td>
                <td className="r">{money(i.value)}</td>
                {showGst && <td className="r">{money(i.gst)}</td>}
                <td className="r b">{money(i.final)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total · {items.length} item{items.length === 1 ? '' : 's'}</td>
              <td className="r">{tot.pcs}</td>
              <td className="r">{g3(tot.gross)}</td>
              <td className="r">{g3(tot.stone)}</td>
              <td className="r">{g3(tot.net)}</td>
              <td colSpan={2} />
              <td className="r">{money(gross)}</td>
              {showGst && <td className="r">{money(gst)}</td>}
              <td className="r">{money(doc.amount)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {/* ── Totals ─────────────────────────────── */}
      <section className="iv-foot-grid">
        <div>
          <div className="iv-words">
            <span>Amount paid in words</span>
            {rupeesInWords(doc.amount)}
          </div>
          <table className="iv-kv iv-pay">
            <tbody>
              {pledge ? (
                <>
                  <Row k="Release paid by" v={`${doc.cashAmount > 0 ? 'Cash' : 'Bank transfer'} · ₹ ${money(releasePaid)}`} />
                  {doc.accountAmount > 0 && bank && <Row k="To account" v={`${bank.holder ? `${bank.holder} · ` : ''}${bank.bankName} ${maskAccount(bank.accountNo)}${bank.ifsc ? ` · ${bank.ifsc}` : ''}`} />}
                  {balance > 0 && <Row k="Balance paid by" v={`${doc.cashAmount > 0 ? 'Cash' : 'Bank transfer'} · ₹ ${money(balancePaid)} to the customer`} />}
                </>
              ) : (
                <>
                  <Row k="Payment mode" v={payoutLabel(doc.payoutMode)} />
                  {doc.cashAmount > 0 && <Row k="Paid in cash" v={`₹ ${money(doc.cashAmount)}`} />}
                  {doc.accountAmount > 0 && <Row k="Bank transfer" v={`₹ ${money(doc.accountAmount)}`} />}
                  {doc.accountAmount > 0 && bank && <Row k="To account" v={`${bank.holder ? `${bank.holder} · ` : ''}${bank.bankName} ${maskAccount(bank.accountNo)}${bank.ifsc ? ` · ${bank.ifsc}` : ''}`} />}
                </>
              )}
            </tbody>
          </table>
        </div>

        <table className="iv-totals">
          <tbody>
            {pledge && (
              <>
                <tr>
                  <th>Release paid to {lender}</th>
                  <td>₹ {money(releasePaid)}</td>
                </tr>
                {balance > 0 && (
                  <tr>
                    <th>Balance paid to customer</th>
                    <td>₹ {money(balancePaid)}</td>
                  </tr>
                )}
              </>
            )}
            <tr className="iv-grand">
              <th>{pledge ? 'Total amount paid' : 'Net amount paid'}</th>
              <td>₹ {money(doc.amount)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {withGst && <p className="iv-note">GST of ₹ {money(gst)} has been withheld from the payout and will be remitted to the government under GSTIN {COMPANY.gstin}.</p>}

      {/* ── Declaration, terms, signatures ─────────────────────────────── */}
      <section className="iv-declare">
        <b>Declaration by the customer.</b>{' '}
        {pledge ? (
          <>
            I, {customer.name}, confirm that the ornaments described above are my own property and were pledged with {lender}
            {pledge.slipNo ? ` (slip no. ${pledge.slipNo})` : ''}; that {COMPANY.name} paid ₹ {money(releasePaid)} to {lender} on my behalf to release them;
            that I have willingly sold them to {COMPANY.name} for ₹ {money(gross)}
            {balance > 0 ? <>; and that I have received the balance of ₹ {money(balancePaid)}.</> : '.'}
          </>
        ) : (
          <>
            I, {customer.name}, confirm that the ornaments described above are my own property, that I have willingly sold them to {COMPANY.name}, and
            that I have received the amount stated above.
          </>
        )}
      </section>

      <section className="iv-terms">
        <div className="iv-terms-h">Terms &amp; conditions</div>
        <ol>
          {TERMS.map((t) => <li key={t}>{t}</li>)}
        </ol>
      </section>

      <section className="iv-sign">
        <div>
          <div className="iv-sign-line" />
          Customer signature
          <small>{customer.name}</small>
        </div>
        <div>
          <div className="iv-sign-for">For {COMPANY.name}</div>
          <div className="iv-sign-line" />
          Authorised signatory
          {by?.name && <small>{by.name}</small>}
        </div>
      </section>

      <footer className="iv-bottom">
        <span>This is a computer-generated invoice.</span>
        <span className="mono">{doc.billNo}</span>
      </footer>
    </div>
  );
}
