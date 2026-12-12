import { useMemo, useState } from 'react';
import { Anchor, Badge, Button, ScrollArea, SegmentedControl, SimpleGrid, Text, Tooltip } from '@mantine/core';
import { IconCash, IconCircleCheck, IconClockHour4, IconPrinter, IconReceipt } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../data/hooks';
import { inScope, isToday } from '../../data/selectors';
import { TXN_TYPES, nextPledgeStage, payoutLabel } from '../../config';
import { DataTable } from '../../components/DataTable';
import { Empty, PageHeader, StatCard } from '../../components/ui';
import { saleSummary } from '../../lib/saleCalc';
import { fmtDateTime, fromNow, inr } from '../../lib/format';
import { SaleDrawer } from './Approvals';

const isPledge = (s) => s.txnModel === 'pledge_release';

/** Head office pays approved sales here: record the payment (UTR for transfers) and the bill is generated. */
export default function Payments() {
  const { branchId, gstOnly } = useAuth();
  const { sales, transactions, customers, branches, users, loading } = useData('sales', 'transactions', 'customers', 'branches', 'users');
  const [tab, setTab] = useState('due');
  const [openId, setOpenId] = useState(null);
  const customerById = useMemo(() => Object.fromEntries(customers.map((c) => [c.id, c])), [customers]);
  const branchById = useMemo(() => Object.fromEntries(branches.map((b) => [b.id, b])), [branches]);
  const txnById = useMemo(() => Object.fromEntries(transactions.map((t) => [t.id, t])), [transactions]);
  const userById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);

  const scoped = inScope(sales, branchId);
  // To pay: approved sales, and pledges whose next step is head office's.
  const due = scoped.filter((s) => s.status === 'approved' && (!isPledge(s) || nextPledgeStage(s)?.by === 'admin'));
  // Paid: billed sales (the GST admin only sees ones with GST withheld).
  const paid = scoped.filter((s) => s.status === 'billed' && (!gstOnly || s.gstWithheld));
  const paidAt = (s) => txnById[s.transactionId]?.payment?.recordedAt ?? s.billedAt;
  const paidToday = paid.filter((s) => isToday(paidAt(s)));
  const payable = (s) => saleSummary(s).payable;
  const sumOf = (list) => list.reduce((x, s) => x + (payable(s) || 0), 0);
  const rows = tab === 'due' ? due : tab === 'today' ? paidToday : paid;
  const open = openId ? sales.find((s) => s.id === openId) : null;

  return (
    <>
      <PageHeader title="Payments" subtitle="Approved sales waiting for payment to the customer. Record the payment (UTR for transfers) and the invoice is generated." />
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="sm" mb="md">
        <StatCard label="To pay" value={due.length} icon={IconClockHour4} color={due.length ? 'orange' : 'gray'} loading={loading} hint="Approved, not paid yet" />
        <StatCard label="Amount to pay" value={inr(sumOf(due))} icon={IconCash} color="orange" loading={loading} />
        <StatCard label="Paid today" value={paidToday.length} icon={IconCircleCheck} color="green" loading={loading} />
        <StatCard label="Paid today (₹)" value={inr(sumOf(paidToday))} icon={IconReceipt} color="green" loading={loading} />
      </SimpleGrid>
      <ScrollArea type="never" mb="sm" offsetScrollbars={false}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          data={[
            { value: 'due', label: `To pay (${due.length})` },
            { value: 'today', label: `Paid today (${paidToday.length})` },
            { value: 'paid', label: `All paid (${paid.length})` },
          ]}
        />
      </ScrollArea>
      <DataTable
        loading={loading}
        rows={rows}
        onRowClick={(s) => setOpenId(s.id)}
        initialSort={tab === 'due' ? { key: 'approved', dir: 'asc' } : { key: 'paid', dir: 'desc' }}
        empty={<Empty icon={IconCash} title={tab === 'due' ? 'Nothing to pay right now' : 'No payments here'} description={tab === 'due' ? 'Sales you approve with “Approve only” wait here.' : undefined} />}
        columns={[
          { key: 'ref', header: 'Ref', mobile: false, render: (s) => <Text size="sm" className="mono">{s.ref}</Text> },
          tab === 'due'
            ? { key: 'approved', header: 'Approved', sort: (s) => s.decidedAt, render: (s) => <div><Text size="sm">{fmtDateTime(s.decidedAt)}</Text><Text size="xs" c="dimmed">{fromNow(s.decidedAt)}</Text></div> }
            : { key: 'paid', header: 'Paid', sort: (s) => paidAt(s), render: (s) => <div><Text size="sm">{fmtDateTime(paidAt(s))}</Text><Text size="xs" c="dimmed">{userById[txnById[s.transactionId]?.payment?.recordedBy]?.name ?? ''}</Text></div> },
          { key: 'branch', header: 'Branch', hidden: !!branchId, sort: (s) => branchById[s.branchId]?.name, render: (s) => branchById[s.branchId]?.name },
          { key: 'customer', header: 'Customer', mobile: 'title', sort: (s) => customerById[s.customerId]?.name, render: (s) => <div><Text size="sm" fw={500}>{customerById[s.customerId]?.name}</Text><Text size="xs" c="dimmed">{customerById[s.customerId]?.mobile}</Text></div> },
          { key: 'type', header: 'Type', mobile: 'badge', render: (s) => <Badge variant="light" color={isPledge(s) ? 'violet' : 'gold'}>{TXN_TYPES[s.txnModel]}</Badge> },
          { key: 'mode', header: 'Pay by', render: (s) => <Text size="sm">{payoutLabel(s.payoutMode)}</Text> },
          {
            key: 'amount', header: 'Amount', align: 'right', sort: payable,
            render: (s) => {
              const sum = saleSummary(s);
              return (
                <div>
                  <Text size="sm" fw={600} className="num">{inr(payable(s))}</Text>
                  {isPledge(s) && sum.balance > 0 && (
                    <Text size="xs" c="dimmed" className="num">release {inr(sum.releasePaid)} · balance {inr(sum.balancePaid)}</Text>
                  )}
                  {isPledge(s) && tab === 'due' && s.pledge?.balance == null && <Text size="xs" c="dimmed">balance not entered yet</Text>}
                </div>
              );
            },
          },
          tab === 'due'
            ? {
                key: 'next', header: 'Next step', render: (s) => (isPledge(s)
                  ? <Text size="xs" c="grape.7" fw={600}>{nextPledgeStage(s)?.label}</Text>
                  : <Text size="xs" c="dimmed">{s.payoutMode === 'cash' ? 'Pay cash' : 'Transfer & enter UTR'}</Text>),
              }
            : { key: 'utr', header: 'UTR / ref', render: (s) => <Text size="sm" className="mono">{txnById[s.transactionId]?.payment?.reference || '—'}</Text> },
          {
            key: 'action', header: '', align: 'right', render: (s) => (tab === 'due'
              ? <Button size="xs" color="green" leftSection={<IconReceipt size={14} />} onClick={(e) => { e.stopPropagation(); setOpenId(s.id); }}>{isPledge(s) ? 'Open' : 'Pay'}</Button>
              : (
                <Tooltip label="Print bill">
                  <Anchor href={`/print/bill/${s.transactionId}`} target="_blank" onClick={(e) => e.stopPropagation()} size="sm">
                    <IconPrinter size={18} />
                  </Anchor>
                </Tooltip>
              )),
          },
        ]}
      />
      {open && <SaleDrawer key={open.id + open.status} sale={open} customer={customerById[open.customerId]} branch={branchById[open.branchId]} onClose={() => setOpenId(null)} />}
    </>
  );
}
