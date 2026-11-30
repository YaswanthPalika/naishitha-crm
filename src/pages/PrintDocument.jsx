import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Button, Center, Group, Loader, Text } from '@mantine/core';
import { IconLock, IconPrinter, IconX } from '@tabler/icons-react';
import { useData } from '../data/hooks';
import { useAuth } from '../auth/AuthContext';
import { isGstBill, isToday } from '../data/selectors';
import { fmtDate, fmtDateTime, inr, maskAccount } from '../lib/format';
import { totals } from '../lib/calc';
import { BRAND, TXN_TYPES, idTypeLabel, payoutLabel } from '../config';
import { Empty } from '../components/ui';
import { Invoice } from '../components/Invoice';

export default function PrintDocument() {
  const { kind, id } = useParams();
  const { can, gstOnly } = useAuth();
  const d = useData('transactions', 'estimates', 'customers', 'branches', 'users', 'sales');
  const isBill = kind === 'bill';
  const doc = isBill ? d.transactions.find((t) => t.id === id) : d.estimates.find((e) => e.id === id);
  const customer = doc && d.customers.find((c) => c.id === doc.customerId);
  const branch = doc && d.branches.find((b) => b.id === doc.branchId);
  const by = doc && d.users.find((u) => u.id === doc.createdBy);
  const sale = doc?.saleId ? d.sales.find((x) => x.id === doc.saleId) : null;
  const pledge = sale?.txnModel === 'pledge_release' ? sale.pledge : null;

  // "Print" buttons open this page with ?print=1 to go straight to the print dialog.
  const [params] = useSearchParams();
  const autoPrint = params.get('print') === '1';
  // The GST admin can only open GST bills (no estimates, no non-GST bills).
  const hidden = gstOnly && !(isBill && isGstBill(doc));
  const ready = !d.loading && !!doc && !!customer && !hidden && (can('history.view') || isToday(doc.createdAt));
  useEffect(() => {
    if (!autoPrint || !ready) return undefined;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [autoPrint, ready]);

  useEffect(() => {
    if (doc) document.title = `${isBill ? 'Invoice' : 'Estimate'} ${isBill ? doc.billNo : doc.estNo}`;
  }, [doc, isBill]);

  if (d.loading) {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  }
  if (!doc || !customer || hidden) return <Empty title="Document not found" />;
  if (!can('history.view') && !isToday(doc.createdAt)) {
    return <Empty icon={IconLock} title="Only today's documents can be printed" description="Older bills and estimates are available to head office." />;
  }

  const toolbar = (
    <Group justify="center" gap="sm" mt="md" className="no-print">
      <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
        Print / Save as PDF
      </Button>
      <Button variant="default" leftSection={<IconX size={16} />} onClick={() => window.close()}>
        Close
      </Button>
    </Group>
  );

  if (isBill) {
    return (
      <div className="print-wrap">
        {toolbar}
        <div className="print-sheet">
          <Invoice doc={doc} customer={customer} branch={branch} sale={sale} by={by} />
        </div>
        <Text size="xs" c="dimmed" ta="center" mb="md" className="no-print">
          Tip: choose “Save as PDF” in the print dialog to download.
        </Text>
      </div>
    );
  }

  const t = totals(doc.items);

  return (
    <div style={{ background: 'var(--app-bg)', minHeight: '100vh', padding: '1px 12px' }}>
      <Group justify="center" gap="sm" mt="md" className="no-print">
        <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
          Print / Save as PDF
        </Button>
        <Button variant="default" leftSection={<IconX size={16} />} onClick={() => window.close()}>
          Close
        </Button>
      </Group>

      <div className="print-page">
        <div style={{ textAlign: 'center', borderBottom: '2px solid #111', paddingBottom: 12, marginBottom: 16 }}>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{BRAND.name}</div>
          <div style={{ fontSize: 13 }}>
            {branch?.name} branch · {branch?.address}, {branch?.city} · Ph {branch?.phone}
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 10, letterSpacing: 1 }}>{isBill ? 'PURCHASE BILL' : 'ESTIMATE SLIP'}</div>
          {!isBill && <div style={{ color: '#b91c1c', fontSize: 12, fontWeight: 600 }}>ESTIMATE — NOT A TAX INVOICE · valid only on {fmtDate(doc.createdAt)}</div>}
          {isBill && doc.status === 'cancelled' && <div style={{ color: '#b91c1c', fontSize: 16, fontWeight: 700 }}>CANCELLED — {doc.cancelReason}</div>}
        </div>

        <table style={{ marginBottom: 16, border: 'none' }}>
          <tbody>
            <tr>
              <td style={{ border: 'none', padding: '2px 0' }}>
                <b>{isBill ? 'Bill no' : 'Estimate no'}:</b> {isBill ? doc.billNo : doc.estNo}
              </td>
              <td style={{ border: 'none', padding: '2px 0', textAlign: 'right' }}>
                <b>Date:</b> {fmtDateTime(doc.createdAt)}
              </td>
            </tr>
            <tr>
              <td style={{ border: 'none', padding: '2px 0' }}>
                <b>Customer:</b> {customer.name} ({customer.code})
              </td>
              <td style={{ border: 'none', padding: '2px 0', textAlign: 'right' }}>
                <b>Mobile:</b> {customer.mobile}
              </td>
            </tr>
            <tr>
              <td style={{ border: 'none', padding: '2px 0' }}>
                <b>Address:</b> {[customer.area, customer.city, customer.state].filter(Boolean).join(', ') || '—'}
              </td>
              <td style={{ border: 'none', padding: '2px 0', textAlign: 'right' }}>
                {isBill && (
                  <>
                    <b>Type:</b> {TXN_TYPES[doc.type]}
                  </>
                )}
              </td>
            </tr>
            {isBill && (
              <tr>
                <td style={{ border: 'none', padding: '2px 0' }}>
                  <b>ID:</b> {customer.idType ? `${idTypeLabel(customer.idType)} · ${customer.idNumber}` : '—'}
                  {customer.pan && <> · <b>PAN:</b> {customer.pan}</>}
                </td>
                <td style={{ border: 'none', padding: '2px 0', textAlign: 'right' }} />
              </tr>
            )}
          </tbody>
        </table>

        {pledge && (
          <table style={{ marginBottom: 16 }}>
            <tbody>
              <tr>
                <th style={{ width: '25%' }}>Pledge slip / loan no.</th>
                <td>{pledge.slipNo}{pledge.institution ? ` · ${pledge.institution}` : ''}</td>
                <th style={{ width: '20%' }}>Gross weight</th>
                <td>{Number(pledge.gross || 0).toFixed(3)} g @ {pledge.purity}%</td>
              </tr>
              <tr>
                <th>Principal</th>
                <td>{inr(pledge.principal)}</td>
                <th>Interest</th>
                <td>{inr(pledge.interest || 0)}</td>
              </tr>
            </tbody>
          </table>
        )}

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Ornament</th>
              <th style={{ textAlign: 'right' }}>Pcs</th>
              <th style={{ textAlign: 'right' }}>Gross (g)</th>
              <th style={{ textAlign: 'right' }}>Stone (g)</th>
              <th style={{ textAlign: 'right' }}>Net (g)</th>
              <th style={{ textAlign: 'right' }}>Purity %</th>
              <th>Basis</th>
              <th style={{ textAlign: 'right' }}>Rate (₹/g)</th>
              <th style={{ textAlign: 'right' }}>Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {doc.items.map((i, k) => (
              <tr key={k}>
                <td>{k + 1}</td>
                <td>{i.ornament}</td>
                <td style={{ textAlign: 'right' }}>{i.pcs}</td>
                <td style={{ textAlign: 'right' }}>{i.gross.toFixed(3)}</td>
                <td style={{ textAlign: 'right' }}>{((i.stone || 0) + (i.dust || 0)).toFixed(3)}</td>
                <td style={{ textAlign: 'right' }}>{i.net.toFixed(3)}</td>
                <td style={{ textAlign: 'right' }}>{i.purity}</td>
                <td>{(i.basis ?? 'cash').toUpperCase()}</td>
                <td style={{ textAlign: 'right' }}>{pledge ? '—' : Number(i.rate || 0).toLocaleString('en-IN')}</td>
                <td style={{ textAlign: 'right' }}>{pledge ? '—' : Number(i.payable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={3} style={{ fontWeight: 700 }}>Total</td>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{t.gross.toFixed(3)}</td>
              <td />
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{t.net.toFixed(3)}</td>
              <td colSpan={3} style={{ textAlign: 'right', fontWeight: 700 }}>{isBill ? (pledge ? 'RELEASE PAYOUT' : 'NET PAYABLE') : 'ESTIMATED TOTAL'}</td>
              <td style={{ textAlign: 'right', fontWeight: 700, fontSize: 15 }}>{inr(isBill ? doc.amount : doc.total)}</td>
            </tr>
          </tbody>
        </table>

        {isBill && (
          <table style={{ marginTop: 16, width: '60%' }}>
            <tbody>
              {doc.approvedAmount != null && (
                <tr>
                  <th style={{ width: '45%' }}>{pledge ? 'Release amount' : 'Approved amount'}</th>
                  <td>{inr(doc.approvedAmount)}</td>
                </tr>
              )}
              {doc.gstAmount > 0 && (
                <tr>
                  <th>GST withheld (3%)</th>
                  <td>− {inr(doc.gstAmount)}</td>
                </tr>
              )}
              <tr>
                <th style={{ width: '45%' }}>Payout mode</th>
                <td>{payoutLabel(doc.payoutMode)}</td>
              </tr>
              <tr>
                <th>Paid in cash</th>
                <td>{inr(doc.cashAmount)}</td>
              </tr>
              <tr>
                <th>Paid to account</th>
                <td>
                  {inr(doc.accountAmount)}
                  {doc.accountAmount > 0 && customer.bank && ` · ${customer.bank.bankName} ${maskAccount(customer.bank.accountNo)}`}
                </td>
              </tr>
            </tbody>
          </table>
        )}

        <p style={{ fontSize: 11, fontStyle: 'italic', marginTop: 16 }}>
          {isBill
            ? 'I declare that the gold sold is my own property and I have the full right to sell it. I have received the amount stated above.'
            : 'This is a non-binding estimate based on the rate and assessment on the date of issue. Final amounts are confirmed on the bill after KYC. This estimate is not a receipt of any payment.'}
        </p>

        {isBill && (
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 56, fontSize: 13 }}>
            <div style={{ borderTop: '1px solid #111', paddingTop: 4, width: 200, textAlign: 'center' }}>Customer signature</div>
            <div style={{ borderTop: '1px solid #111', paddingTop: 4, width: 200, textAlign: 'center' }}>
              For {BRAND.name}
              <br />
              <span style={{ fontSize: 11 }}>{by?.name}</span>
            </div>
          </div>
        )}
      </div>
      <Text size="xs" c="dimmed" ta="center" mb="md" className="no-print">
        Tip: choose “Save as PDF” in the print dialog to download.
      </Text>
    </div>
  );
}
