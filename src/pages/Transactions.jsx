import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Anchor, Badge, Button, Card, Group, Select, SimpleGrid, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconArrowRight, IconCalendar, IconEye, IconPrinter, IconCash, IconCoins, IconDownload, IconReceipt2, IconScale, IconSearch } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { billsFor, inScope } from '../data/selectors';
import { downloadCsv, fmtDateTime, grams, inr, todayKey } from '../lib/format';
import { SALE_STATUS, TXN_TYPES, payoutLabel } from '../config';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard, StatCard } from '../components/ui';

const PRESETS = {
  today: () => [todayKey(), todayKey()],
  week: () => [dayjs().subtract(6, 'day').format('YYYY-MM-DD'), todayKey()],
  month: () => [dayjs().startOf('month').format('YYYY-MM-DD'), todayKey()],
};

export default function Transactions() {
  const { branchId, can, isAdmin, gstOnly } = useAuth();
  const d = useData('transactions', 'customers', 'branches', 'sales');
  const navigate = useNavigate();

  const history = can('history.view');
  // Margin is internal: only the super admin sees it (never the GST admin or branches).
  const superAdmin = isAdmin && !gstOnly;
  const [pickedRange, setRange] = useState(PRESETS.today());
  // Branch users can only ever see today's bills; past days are head office only.
  const range = history ? pickedRange : PRESETS.today();
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);

  // Sales sent for approval show here too, until they become bills.
  const saleRows = useMemo(
    () =>
      inScope(d.sales, branchId)
        .filter((x) => ['pending', 'approved', 'rejected'].includes(x.status) && (!gstOnly || x.gstWithheld))
        .map((x) => ({
          id: x.id,
          kind: 'sale',
          billNo: '',
          ref: x.ref,
          createdAt: x.submittedAt ?? x.createdAt,
          customerId: x.customerId,
          branchId: x.branchId,
          type: x.txnModel,
          grossWeight: x.totals?.gross ?? 0,
          netWeight: x.totals?.net ?? 0,
          amount: x.totals?.payable ?? 0,
          marginAmount: x.totals?.margin ?? 0,
          calculatedAmount: x.totals?.calculated ?? 0,
          payoutMode: x.payoutMode,
          cashAmount: 0,
          accountAmount: 0,
          status: x.status,
          decisionNote: x.decisionNote,
        })),
    [d.sales, branchId, gstOnly],
  );

  const rows = useMemo(() => {
    const [from, to] = range;
    const term = q.trim().toLowerCase();
    return [...saleRows, ...billsFor(inScope(d.transactions, branchId), gstOnly)].filter((t) => {
      const day = dayjs(t.createdAt).format('YYYY-MM-DD');
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (type !== 'all' && t.type !== type) return false;
      if (status !== 'all' && t.status !== status) return false;
      if (term) {
        const c = customerById[t.customerId];
        if (![t.billNo, t.ref, c?.name, c?.mobile].some((v) => v?.toLowerCase().includes(term))) return false;
      }
      return true;
    });
  }, [saleRows, d.transactions, branchId, range, type, status, q, customerById, gstOnly]);

  const paid = rows.filter((t) => t.status === 'paid');
  const sum = (f) => paid.reduce((s, t) => s + f(t), 0);
  const presetActive = Object.entries(PRESETS).find(([, f]) => f().join() === range.join())?.[0];

  const exportCsv = () =>
    downloadCsv(`transactions-${range[0]}-to-${range[1]}.csv`, [
      ['Bill no', 'Date', 'Branch', 'Customer', 'Mobile', 'Type', 'Gross (g)', 'Net (g)', 'Amount', 'Payout mode', 'Cash', 'Account', 'Status'],
      ...rows.map((t) => [
        t.billNo || t.ref, fmtDateTime(t.createdAt), branchById[t.branchId]?.name, customerById[t.customerId]?.name, customerById[t.customerId]?.mobile,
        TXN_TYPES[t.type], t.grossWeight, t.netWeight, t.amount, payoutLabel(t.payoutMode), t.cashAmount, t.accountAmount, t.kind === 'sale' ? SALE_STATUS[t.status].label : t.status,
      ]),
    ]);


  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle={history ? 'Bills, and sales waiting for approval or billing. Filter by date, type, status or customer.' : `Today's bills and sales in progress · ${dayjs().format('DD MMM YYYY')}. Older ones are available to head office.`}
        actions={
          <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        }
      />

      <Stack gap="lg">
        <Card>
          <Group align="flex-end" gap="sm" wrap="wrap">
            {history && (
            <>
            <DatePickerInput
              type="range"
              label="Date range"
              leftSection={<IconCalendar size={16} />}
              value={range}
              onChange={(v) => setRange(v)}
              maxDate={todayKey()}
              valueFormat="DD MMM YYYY"
              w={{ base: '100%', sm: 270 }}
              allowSingleDateInRange
            />
            <Button.Group>
              {[
                ['today', 'Today'],
                ['week', '7 days'],
                ['month', 'This month'],
              ].map(([k, label]) => (
                <Button key={k} variant={presetActive === k ? 'light' : 'default'} onClick={() => setRange(PRESETS[k]())}>
                  {label}
                </Button>
              ))}
            </Button.Group>
            </>
            )}
            <Select
              label="Type"
              w={170}
              value={type}
              onChange={setType}
              data={[{ value: 'all', label: 'All types' }, ...Object.entries(TXN_TYPES).map(([value, label]) => ({ value, label }))]}
            />
            <Select
              label="Status"
              w={180}
              value={status}
              onChange={setStatus}
              data={[
                { value: 'all', label: 'All' },
                { value: 'pending', label: 'Awaiting approval' },
                { value: 'approved', label: 'Approved · to bill' },
                { value: 'rejected', label: 'Rejected' },
                { value: 'paid', label: 'Paid' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
            />
            <TextInput label="Search" placeholder="Bill no, name or mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ flex: 1, minWidth: 200 }} />
          </Group>
        </Card>

        <SimpleGrid cols={{ base: 2, lg: 4 }}>
          <StatCard label="Paid bills" value={paid.length} icon={IconReceipt2} color="teal" loading={d.loading} />
          <StatCard label="Net gold" value={grams(sum((t) => t.netWeight))} icon={IconScale} loading={d.loading} />
          <StatCard label="Total payout" value={inr(sum((t) => t.amount))} icon={IconCoins} color="green" loading={d.loading} />
          <StatCard label="Paid in cash" value={inr(sum((t) => t.cashAmount))} hint={`${inr(sum((t) => t.accountAmount))} to bank accounts`} icon={IconCash} color="blue" loading={d.loading} />
        </SimpleGrid>

        <SectionCard title={`${rows.length} transaction(s)`} icon={IconReceipt2} padding={0}>
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={1000}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={<Empty icon={IconReceipt2} title="No bills for this filter" description="Try a wider date range." />}
            columns={[
              {
                key: 'bill',
                header: 'Bill #',
                sort: (t) => t.billNo || t.ref,
                render: (t) =>
                  t.kind === 'sale' ? (
                    <>
                      <Badge size="sm" variant="light" color="gray">Bill pending</Badge>
                      <Text size="xs" c="dimmed" className="mono">{t.ref}</Text>
                    </>
                  ) : (
                    <Text className="mono">{t.billNo}</Text>
                  ),
              },
              { key: 'date', header: 'Date', sort: (t) => t.createdAt, render: (t) => fmtDateTime(t.createdAt) },
              {
                key: 'customer',
                header: 'Customer',
                sort: (t) => customerById[t.customerId]?.name,
                render: (t) => (
                  <>
                    <Anchor component={Link} to={`/customers/${t.customerId}`} size="sm" fw={500}>{customerById[t.customerId]?.name}</Anchor>
                    <Text size="xs" c="dimmed">{customerById[t.customerId]?.mobile}</Text>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!branchId, sort: (t) => branchById[t.branchId]?.name, render: (t) => branchById[t.branchId]?.name },
              { key: 'type', header: 'Type', render: (t) => <Badge color={t.type === 'gold_in_hand' ? 'teal' : 'indigo'}>{TXN_TYPES[t.type]}</Badge> },
              { key: 'net', header: 'Net wt', align: 'right', sort: (t) => t.netWeight, render: (t) => <span className="num">{grams(t.netWeight)}</span> },
              { key: 'amount', header: 'Amount', align: 'right', sort: (t) => t.amount, render: (t) => <Text size="sm" fw={600} className="num" td={t.status === 'cancelled' ? 'line-through' : undefined}>{inr(t.amount)}</Text> },
              {
                key: 'margin',
                header: 'Margin',
                align: 'right',
                hidden: !superAdmin,
                sort: (t) => t.marginAmount ?? 0,
                render: (t) => {
                  const m = Number(t.marginAmount) || 0;
                  const base = Number(t.calculatedAmount) || 0;
                  if (!m) return <Text size="sm" c="dimmed">—</Text>;
                  return (
                    <Text size="sm" className="num" c="orange.8">
                      {inr(m)}
                      {base > 0 && <Text span size="xs" c="dimmed"> ({((m / base) * 100).toFixed(1)}%)</Text>}
                    </Text>
                  );
                },
              },
              { key: 'mode', header: 'Payout', render: (t) => <Text size="sm">{payoutLabel(t.payoutMode)}</Text> },
              {
                key: 'status',
                header: 'Status',
                render: (t) =>
                  t.kind === 'sale' ? (
                    <Tooltip label={t.decisionNote || ''} disabled={!t.decisionNote} multiline w={240}>
                      <Badge color={SALE_STATUS[t.status].color}>{t.status === 'approved' ? 'Approved · to bill' : SALE_STATUS[t.status].label}</Badge>
                    </Tooltip>
                  ) : t.status === 'paid' ? (
                    <Badge color="green">Paid</Badge>
                  ) : (
                    <Tooltip label={t.cancelReason} multiline w={240}>
                      <Badge color="gray">Cancelled</Badge>
                    </Tooltip>
                  ),
              },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (t) =>
                  t.kind === 'sale' ? (
                    isAdmin && t.status === 'pending' ? (
                      <Button size="xs" variant="light" onClick={() => navigate('/admin/approvals')}>Review</Button>
                    ) : (
                      <Button size="xs" variant={t.status === 'approved' ? 'filled' : 'light'} rightSection={<IconArrowRight size={14} />} onClick={() => navigate(`/transactions/${t.id}`)}>
                        Continue
                      </Button>
                    )
                  ) : (
                  <Group gap={6} justify="flex-end" wrap="nowrap">
                    {t.saleId ? (
                      <Button size="xs" variant="light" leftSection={<IconEye size={14} />} onClick={() => navigate(`/transactions/${t.saleId}`)}>
                        View bill
                      </Button>
                    ) : (
                      <Button size="xs" variant="light" leftSection={<IconEye size={14} />} component="a" href={`/print/bill/${t.id}`} target="_blank">
                        View bill
                      </Button>
                    )}
                    <Button size="xs" variant="default" leftSection={<IconPrinter size={14} />} component="a" href={`/print/bill/${t.id}?print=1`} target="_blank">
                      Print
                    </Button>
                  </Group>
                  ),
              },
            ]}
          />
        </SectionCard>
      </Stack>

    </>
  );
}
