import { COMPANY, KARATS, TXN_TYPES, idTypeLabel, payoutLabel } from '../config';
import { fmtDate, fmtTime, maskAccount, maskId, rupeesInWords } from '../lib/format';
import { Logo } from './Logo';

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

/** Shares the margin and GST across rows by value; the last row takes the rounding so totals match exactly. */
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
  const fineOf = (i) => (i.net || 0) * ((i.purity || 0) / 100);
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
  const value = pledge ? gross : doc.calculatedAmount ?? Math.round(linesValue * 100) / 100;
  const marginTotal = Math.round((value - gross) * 100) / 100; // includes any head office adjustment
  const showMargin = Math.abs(marginTotal) >= 0.01;
  const showGst = withGst;
  const rows = allocate(lines, linesValue, marginTotal, gst);
  const address = [customer.area, customer.city, customer.state].filter(Boolean).join(', ');
  const idText = customer.idType ? `${idTypeLabel(customer.idType)} · ${customer.idType === 'pan' ? customer.idNumber : maskId(customer.idNumber)}` : '';

  return (
    <div className="iv">
      {doc.status === 'cancelled' && <div className="iv-stamp">CANCELLED</div>}

      {/* ── Letterhead ─────────────────────────────── */}
      <header className="iv-top">
        <div className="iv-company">
          <div className="iv-brandrow">
            <Logo size={42} radius={0} />
            <div>
              <h1>{COMPANY.name}</h1>
              <div className="iv-tagline">{COMPANY.tagline}</div>
            </div>
          </div>
          <div>
            <div className="iv-addr">
              {branch?.name} branch · {[branch?.address, branch?.city].filter(Boolean).join(', ')}
              <br />
              Tel {COMPANY.phone} · {COMPANY.email} · {COMPANY.website}
              {withGst && (
                <>
                  <br />
                  <b>GSTIN {COMPANY.gstin}</b> · State {COMPANY.stateName} ({COMPANY.stateCode})
                </>
              )}
            </div>
          </div>
        </div>
        <div className="iv-doc">
          <div className="iv-docsub">Purchase of gold · {TXN_TYPES[doc.type]}</div>
          <table className="iv-kv iv-kv-right">
            <tbody>
              <Row k="Invoice no." v={<span className="mono">{doc.billNo}</span>} strong />
              <Row k="Date" v={`${fmtDate(doc.createdAt)}, ${fmtTime(doc.createdAt)}`} />
              {withGst && <Row k="Place of supply" v={`${COMPANY.stateCode} – ${COMPANY.stateName}`} />}
            </tbody>
          </table>
        </div>
      </header>

      {/* ── Document title, centred above the two cards ─────────────── */}
      <div className="iv-titleband">
        <div className="iv-doctitle">{withGst ? 'Tax Invoice' : 'Invoice'}</div>
      </div>

      {/* ── Parties ─────────────────────────────── */}
      <section className="iv-parties">
        <div className="iv-panel">
          <div className="iv-panel-h">{pledge ? 'Pledge release' : 'Transaction'}</div>
          <div className="iv-panel-b">
            <table className="iv-kv">
              <tbody>
                <Row k="Type" v={TXN_TYPES[doc.type]} strong />
                <Row k="Branch" v={`${branch?.name ?? ''} (${branch?.code ?? ''})`} />
                {pledge ? (
                  <>
                    <Row k="Pledge slip no." v={pledge.slipNo} strong />
                    <Row k="Pledged with" v={pledge.institution} />
                    <Row k="Principal" v={`₹ ${money(pledge.principal)}`} />
                    <Row k="Interest + charges" v={`₹ ${money((pledge.interest || 0) + (pledge.charges || 0))}`} />
                  </>
                ) : (
                  <>
                    <Row k="Payout" v={payoutLabel(doc.payoutMode)} />
                    <Row k="Ornaments" v={`${items.length} item(s) · ${g3(tot.net)} g net`} />
                    <Row k="HSN code" v={COMPANY.hsn} />
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="iv-panel">
          <div className="iv-panel-h">Customer (seller)</div>
          <div className="iv-panel-b iv-customer">
            <table className="iv-kv">
              <tbody>
                <Row k="Name" v={customer.name} strong />
                <Row k="Customer code" v={customer.code} />
                <Row k="Mobile" v={customer.mobile} />
                <Row k="Address" v={address} />
                <Row k="ID proof" v={idText} />
                <Row k="PAN" v={customer.pan} />
              </tbody>
            </table>
            {photo && <img className="iv-photo" src={photo} alt="Customer" />}
          </div>
        </div>
      </section>

      {/* ── Items ─────────────────────────────── */}
      {items.length > 0 && (
        <table className="iv-items">
          <thead>
            <tr>
              <Th className="c" style={{ width: 22 }} label="#" unit="" />
              <Th label="Gold ornament" unit="" />
              <Th className="r" label="Pcs" unit="" />
              <Th className="r" label="Gross wt" unit="g" />
              <Th className="r" label="Stone" unit="g" />
              <Th className="c" label="Karat" unit="" />
              <Th className="c" label="Purity" unit="%" />
              <Th label="Testing" unit="" />
              <Th className="r" label="Rate" unit="₹/g" />
              <Th className="r" label="Gold value" unit="₹" />
              {showMargin && <Th className="r" label={marginTotal < 0 ? 'Adjust.' : 'Margin'} unit="₹" />}
              {showGst && <Th className="r" label="GST 3%" unit="₹" />}
              <Th className="r iv-col-key" label="Net wt" unit="g" />
              <Th className="r iv-col-key" label="Amount" unit="₹" />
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
                <td className="c">{karatOf(i)}</td>
                <td className="c">{Number(i.purity || 0).toFixed(2)}</td>
                <td>{i.test || '—'}</td>
                <td className="r">{money(i.rate)}</td>
                <td className="r">{money(i.value)}</td>
                {showMargin && <td className="r">{i.margin < 0 ? '+ ' : ''}{money(Math.abs(i.margin))}</td>}
                {showGst && <td className="r">{money(i.gst)}</td>}
                <td className="r b iv-col-key">{g3(i.net)}</td>
                <td className="r b iv-col-key">{money(i.final)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total · {items.length} item{items.length === 1 ? '' : 's'}</td>
              <td className="r">{tot.pcs}</td>
              <td className="r">{g3(tot.gross)}</td>
              <td className="r">{g3(tot.stone)}</td>
              <td colSpan={4} />
              <td className="r">{money(value)}</td>
              {showMargin && <td className="r">{marginTotal < 0 ? '+ ' : ''}{money(Math.abs(marginTotal))}</td>}
              {showGst && <td className="r">{money(gst)}</td>}
              <td className="r iv-col-key">{g3(tot.net)}</td>
              <td className="r iv-col-key">{money(doc.amount)}</td>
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
              <Row k="Payment mode" v={payoutLabel(doc.payoutMode)} />
              {doc.cashAmount > 0 && <Row k="Paid in cash" v={`₹ ${money(doc.cashAmount)}`} />}
              {doc.accountAmount > 0 && <Row k="Bank transfer" v={`₹ ${money(doc.accountAmount)}`} />}
              {doc.accountAmount > 0 && bank && <Row k="To account" v={`${bank.holder ? `${bank.holder} · ` : ''}${bank.bankName} ${maskAccount(bank.accountNo)}${bank.ifsc ? ` · ${bank.ifsc}` : ''}`} />}
            </tbody>
          </table>
        </div>

        <table className="iv-totals">
          <tbody>
            <tr className="iv-grand">
              <th>{pledge ? 'Release paid' : 'Net amount paid'}</th>
              <td>₹ {money(doc.amount)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {withGst && <p className="iv-note">GST of ₹ {money(gst)} has been withheld from the payout and will be remitted to the government under GSTIN {COMPANY.gstin}.</p>}

      {/* ── Declaration, terms, signatures ─────────────────────────────── */}
      <section className="iv-declare">
        <b>Declaration by the customer.</b> I, {customer.name}, confirm that the ornaments described above are my own property, that I have
        willingly {pledge ? 'had them released and handed over' : 'sold them'} to {COMPANY.name}, and that I have received the amount stated above.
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
