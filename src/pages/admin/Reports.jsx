import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Badge, Button, Group, Paper, ScrollArea, SimpleGrid, Stack, Table, Tabs, Text } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import {
  IconBuildingStore, IconCalendar, IconCash, IconCoins, IconDownload, IconPercentage, IconPrinter, IconReceipt2, IconScale,
  IconTrendingUp, IconUsersGroup, IconWalk,
} from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../data/hooks';
import { billsFor, inScope } from '../../data/selectors';
import { downloadCsv, fmtDate, fmtDateTime, grams, inr, todayKey } from '../../lib/format';
import { ROLE_LABEL, TXN_TYPES, payoutLabel, roleOf } from '../../config';
import { DataTable } from '../../components/DataTable';
import { Empty, PageHeader, SectionCard, StatCard } from '../../components/ui';

const dayOf = (iso) => dayjs(iso).format('YYYY-MM-DD');
const sum = (rows, f) => rows.reduce((x, r) => x + (Number(f(r)) || 0), 0);
const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—');

const QUICK = [
  { label: 'Today', range: () => [todayKey(), todayKey()] },
  { label: 'This week', range: () => [dayjs().startOf('week').format('YYYY-MM-DD'), todayKey()] },
  { label: 'This month', range: () => [dayjs().startOf('month').format('YYYY-MM-DD'), todayKey()] },
  {
    label: 'Last month',
    range: () => [dayjs().subtract(1, 'month').startOf('month').format('YYYY-MM-DD'), dayjs().subtract(1, 'month').endOf('month').format('YYYY-MM-DD')],
  },
];

/** A totals row under a DataTable (desktop table view only). */
function TotalsRow({ cells }) {
  return (
    <Table.Tfoot>
      <Table.Tr style={{ background: 'var(--mantine-color-default-hover)' }}>
        {cells.map((c, i) => (
          <Table.Td key={i} style={{ textAlign: c.align ?? 'left', fontWeight: 700 }}>
            {c.value}
          </Table.Td>
        ))}
      </Table.Tr>
    </Table.Tfoot>
  );
}

export default function Reports() {
  const { branchId, branch, gstOnly } = useAuth();
  const d = useData('transactions', 'visits', 'customers', 'branches', 'users');
  const [range, setRange] = useState([todayKey(), todayKey()]);
  const [tab, setTab] = useState('daily');
  const [from, to] = [range[0] || null, range[1] || range[0] || null];
  const rangeText = !from ? 'All dates' : from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`;

  const r = useMemo(() => {
    const inRange = (iso) => {
      if (!iso) return false;
      const k = dayOf(iso);
      return (!from || k >= from) && (!to || k <= to);
    };
    const bills = billsFor(inScope(d.transactions, branchId), gstOnly)
      .filter((t) => t.status === 'paid' && inRange(t.createdAt))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const visits = inScope(d.visits, branchId).filter((v) => inRange(v.createdAt));

    const branches = (branchId ? d.branches.filter((b) => b.id === branchId) : d.branches).map((b) => {
      const bt = bills.filter((t) => t.branchId === b.id);
      const bv = visits.filter((v) => v.branchId === b.id);
      return {
        id: b.id,
        branch: b,
        walkIns: bv.length,
        bills: bt.length,
        gold: sum(bt, (t) => t.netWeight),
        payout: sum(bt, (t) => t.amount),
        margin: sum(bt, (t) => t.marginAmount),
        gst: sum(bt, (t) => t.gstAmount),
      };
    });

    const modeKeys = [...new Set(bills.map((t) => t.payoutMode || 'cash'))];
    const modes = modeKeys.map((m) => {
      const mt = bills.filter((t) => (t.payoutMode || 'cash') === m);
      return { id: m, mode: m, bills: mt.length, cash: sum(mt, (t) => t.cashAmount), account: sum(mt, (t) => t.accountAmount), total: sum(mt, (t) => t.amount) };
    });

    const staffIds = [...new Set([...bills.map((t) => t.createdBy), ...visits.map((v) => v.createdBy)].filter(Boolean))];
    const userById = Object.fromEntries(d.users.map((u) => [u.id, u]));
    const staff = staffIds.map((id) => {
      const st = bills.filter((t) => t.createdBy === id);
      const sv = visits.filter((v) => v.createdBy === id);
      return { id, user: userById[id], walkIns: sv.length, bills: st.length, gold: sum(st, (t) => t.netWeight), payout: sum(st, (t) => t.amount) };
    });

    return {
      bills,
      walkIns: visits.length,
      payout: sum(bills, (t) => t.amount),
      gold: sum(bills, (t) => t.netWeight),
      margin: sum(bills, (t) => t.marginAmount),
      gst: sum(bills, (t) => t.gstAmount),
      branches,
      modes,
      staff,
    };
  }, [d, branchId, gstOnly, from, to]);

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const fileRange = `${from ?? 'all'}-to-${to ?? 'all'}`;

  const exportCsv = () => {
    if (tab === 'branches') {
      downloadCsv(`branch-performance-${fileRange}.csv`, [
        ['Branch', 'Code', 'Walk-ins', 'Bills', 'Gold (g)', 'Payout', ...(gstOnly ? [] : ['Margin']), 'GST', 'Conversion'],
        ...r.branches.map((b) => [b.branch.name, b.branch.code, b.walkIns, b.bills, b.gold.toFixed(3), b.payout.toFixed(2), ...(gstOnly ? [] : [b.margin.toFixed(2)]), b.gst.toFixed(2), pct(b.bills, b.walkIns)]),
      ]);
    } else if (tab === 'modes') {
      downloadCsv(`payment-modes-${fileRange}.csv`, [
        ['Payment mode', 'Bills', 'Cash', 'Bank transfer', 'Total'],
        ...r.modes.map((m) => [payoutLabel(m.mode), m.bills, m.cash.toFixed(2), m.account.toFixed(2), m.total.toFixed(2)]),
      ]);
    } else if (tab === 'staff') {
      downloadCsv(`staff-performance-${fileRange}.csv`, [
        ['Staff', 'Role', 'Branch', 'Walk-ins', 'Bills', 'Gold (g)', 'Payout'],
        ...r.staff.map((s) => [s.user?.name ?? '—', ROLE_LABEL[roleOf(s.user)] ?? '', branchById[s.user?.branchId]?.name ?? 'Head office', s.walkIns, s.bills, s.gold.toFixed(3), s.payout.toFixed(2)]),
      ]);
    } else {
      downloadCsv(`daily-summary-${fileRange}.csv`, [
        ['Date', 'Bill no', 'Customer', 'Mobile', 'Branch', 'Type', 'Gold (g)', 'Payout', ...(gstOnly ? [] : ['Margin']), 'GST'],
        ...r.bills.map((t) => [
          fmtDateTime(t.createdAt), t.billNo, customerById[t.customerId]?.name, customerById[t.customerId]?.mobile, branchById[t.branchId]?.name,
          TXN_TYPES[t.type], Number(t.netWeight || 0).toFixed(3), Number(t.amount || 0).toFixed(2), ...(gstOnly ? [] : [Number(t.marginAmount || 0).toFixed(2)]), Number(t.gstAmount || 0).toFixed(2),
        ]),
      ]);
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={`${branch ? `${branch.name} branch` : 'All branches'} · ${rangeText}${gstOnly ? ' · GST bills only' : ''}`}
        actions={
          <Group gap="xs" className="no-print">
            <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportCsv}>
              Export CSV
            </Button>
            <Button variant="default" leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>
              Print
            </Button>
          </Group>
        }
      />

      <Stack gap="lg">
        <Paper withBorder p="sm" radius="md" className="no-print">
          <Group gap="xs" wrap="wrap" align="flex-end">
            <DatePickerInput
              type="range"
              label="From – to"
              leftSection={<IconCalendar size={16} />}
              value={range}
              onChange={setRange}
              maxDate={todayKey()}
              valueFormat="DD MMM YYYY"
              allowSingleDateInRange
              w={{ base: '100%', sm: 290 }}
            />
            <ScrollArea type="never" style={{ maxWidth: '100%' }}>
              <Group gap={6} wrap="nowrap">
                {QUICK.map((q) => {
                  const [a, b] = q.range();
                  const on = a === from && b === to;
                  return (
                    <Button key={q.label} size="xs" variant={on ? 'filled' : 'default'} onClick={() => setRange([a, b])}>
                      {q.label}
                    </Button>
                  );
                })}
              </Group>
            </ScrollArea>
          </Group>
        </Paper>

        <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }}>
          <StatCard label="Walk-ins" value={r.walkIns} icon={IconWalk} color="blue" loading={d.loading} />
          <StatCard label="Bills" value={r.bills.length} icon={IconReceipt2} color="teal" loading={d.loading} />
          <StatCard label="Total payout" value={inr(r.payout)} icon={IconCoins} color="green" loading={d.loading} />
          <StatCard label="Gold purchased" value={grams(r.gold)} icon={IconScale} loading={d.loading} />
          {gstOnly ? (
            <StatCard label="GST withheld" value={inr(r.gst)} icon={IconCash} color="grape" loading={d.loading} />
          ) : (
            <StatCard label="Margin" value={inr(r.margin)} icon={IconTrendingUp} color="gold" loading={d.loading} />
          )}
          <StatCard label="Conversion" value={pct(r.bills.length, r.walkIns)} icon={IconPercentage} color="violet" hint="Bills ÷ walk-ins" loading={d.loading} />
        </SimpleGrid>

        <Tabs value={tab} onChange={setTab} keepMounted={false}>
          <ScrollArea type="never" className="no-print">
            <Tabs.List style={{ flexWrap: 'nowrap' }}>
              <Tabs.Tab value="daily" leftSection={<IconCalendar size={15} />}>Daily summary</Tabs.Tab>
              <Tabs.Tab value="branches" leftSection={<IconBuildingStore size={15} />}>Branch performance</Tabs.Tab>
              <Tabs.Tab value="modes" leftSection={<IconCash size={15} />}>Payment modes</Tabs.Tab>
              <Tabs.Tab value="staff" leftSection={<IconUsersGroup size={15} />}>Staff performance</Tabs.Tab>
            </Tabs.List>
          </ScrollArea>

          <Tabs.Panel value="daily" pt="md">
            <SectionCard title={`Bills · ${rangeText}`} icon={IconReceipt2} padding={0}>
              <DataTable
                loading={d.loading}
                rows={r.bills}
                pageSize={25}
                minWidth={820}
                empty={<Empty icon={IconReceipt2} title="No bills in this period" />}
                columns={[
                  { key: 'bill', header: 'Bill #', mobile: 'title', sort: (t) => t.billNo, render: (t) => <Text className="mono" fw={600}>{t.billNo}</Text> },
                  { key: 'date', header: 'Date', sort: (t) => t.createdAt, render: (t) => fmtDateTime(t.createdAt) },
                  {
                    key: 'customer',
                    header: 'Customer',
                    sort: (t) => customerById[t.customerId]?.name,
                    render: (t) => (
                      <>
                        <Text size="sm" fw={500}>{customerById[t.customerId]?.name ?? '—'}</Text>
                        <Text size="xs" c="dimmed">{customerById[t.customerId]?.mobile}</Text>
                      </>
                    ),
                  },
                  { key: 'branch', header: 'Branch', hidden: !!branchId, render: (t) => branchById[t.branchId]?.name ?? '—' },
                  { key: 'type', header: 'Type', mobile: 'badge', render: (t) => <Badge color={t.type === 'pledge_release' ? 'red' : 'teal'}>{TXN_TYPES[t.type]}</Badge> },
                  { key: 'gold', header: 'Gold', align: 'right', sort: (t) => t.netWeight, render: (t) => <span className="num">{grams(t.netWeight)}</span> },
                  { key: 'payout', header: 'Payout', align: 'right', sort: (t) => t.amount, render: (t) => <Text size="sm" fw={600} className="num">{inr(t.amount)}</Text> },
                  { key: 'margin', header: 'Margin', align: 'right', hidden: gstOnly, sort: (t) => t.marginAmount, render: (t) => <Text size="sm" c="green.8" className="num">{inr(t.marginAmount)}</Text> },
                  { key: 'gst', header: 'GST', align: 'right', hidden: !gstOnly, render: (t) => <span className="num">{inr(t.gstAmount)}</span> },
                ]}
                footer={
                  <TotalsRow
                    cells={[
                      { value: `Totals · ${r.bills.length} bill(s)` },
                      { value: '' },
                      { value: '' },
                      ...(branchId ? [] : [{ value: '' }]),
                      { value: '' },
                      { value: grams(r.gold), align: 'right' },
                      { value: inr(r.payout), align: 'right' },
                      { value: inr(gstOnly ? r.gst : r.margin), align: 'right' },
                    ]}
                  />
                }
              />
            </SectionCard>
          </Tabs.Panel>

          <Tabs.Panel value="branches" pt="md">
            <SectionCard title={`Branch performance · ${rangeText}`} icon={IconBuildingStore} padding={0}>
              <DataTable
                loading={d.loading}
                rows={r.branches}
                pageSize={20}
                minWidth={720}
                initialSort={{ key: 'payout', dir: 'desc' }}
                columns={[
                  {
                    key: 'branch',
                    header: 'Branch',
                    mobile: 'title',
                    sort: (b) => b.branch.name,
                    render: (b) => (
                      <Group gap={6} wrap="nowrap">
                        <Text size="sm" fw={600}>{b.branch.name}</Text>
                        <Badge size="sm" color="gray">{b.branch.code}</Badge>
                      </Group>
                    ),
                  },
                  { key: 'walkIns', header: 'Walk-ins', align: 'right', sort: (b) => b.walkIns, render: (b) => <span className="num">{b.walkIns}</span> },
                  { key: 'bills', header: 'Bills', align: 'right', sort: (b) => b.bills, render: (b) => <span className="num">{b.bills}</span> },
                  { key: 'gold', header: 'Gold', align: 'right', sort: (b) => b.gold, render: (b) => <span className="num">{grams(b.gold)}</span> },
                  { key: 'payout', header: 'Payout', align: 'right', sort: (b) => b.payout, render: (b) => <Text size="sm" fw={600} className="num">{inr(b.payout)}</Text> },
                  { key: 'margin', header: 'Margin', align: 'right', hidden: gstOnly, sort: (b) => b.margin, render: (b) => <Text size="sm" c="green.8" className="num">{inr(b.margin)}</Text> },
                  { key: 'gst', header: 'GST', align: 'right', sort: (b) => b.gst, render: (b) => <span className="num">{inr(b.gst)}</span> },
                  { key: 'conv', header: 'Conversion', align: 'right', mobile: 'badge', render: (b) => <Badge color="gray">{pct(b.bills, b.walkIns)}</Badge> },
                ]}
              />
            </SectionCard>
          </Tabs.Panel>

          <Tabs.Panel value="modes" pt="md">
            <SectionCard title={`Payment modes · ${rangeText}`} icon={IconCash} padding={0}>
              <DataTable
                loading={d.loading}
                rows={r.modes}
                pageSize={20}
                minWidth={560}
                empty={<Empty icon={IconCash} title="No payments in this period" />}
                columns={[
                  { key: 'mode', header: 'Payment mode', mobile: 'title', render: (m) => <Text size="sm" fw={600}>{payoutLabel(m.mode)}</Text> },
                  { key: 'bills', header: 'Bills', align: 'right', render: (m) => <span className="num">{m.bills}</span> },
                  { key: 'cash', header: 'Cash', align: 'right', render: (m) => <span className="num">{inr(m.cash)}</span> },
                  { key: 'account', header: 'Bank transfer', align: 'right', render: (m) => <span className="num">{inr(m.account)}</span> },
                  { key: 'total', header: 'Total', align: 'right', render: (m) => <Text size="sm" fw={600} className="num">{inr(m.total)}</Text> },
                ]}
                footer={
                  <TotalsRow
                    cells={[
                      { value: 'Totals' },
                      { value: r.bills.length, align: 'right' },
                      { value: inr(sum(r.modes, (m) => m.cash)), align: 'right' },
                      { value: inr(sum(r.modes, (m) => m.account)), align: 'right' },
                      { value: inr(r.payout), align: 'right' },
                    ]}
                  />
                }
              />
            </SectionCard>
          </Tabs.Panel>

          <Tabs.Panel value="staff" pt="md">
            <SectionCard title={`Staff performance · ${rangeText}`} icon={IconUsersGroup} padding={0}>
              <DataTable
                loading={d.loading}
                rows={r.staff}
                pageSize={20}
                minWidth={680}
                initialSort={{ key: 'payout', dir: 'desc' }}
                empty={<Empty icon={IconUsersGroup} title="No staff activity in this period" />}
                columns={[
                  {
                    key: 'name',
                    header: 'Staff',
                    mobile: 'title',
                    sort: (s) => s.user?.name,
                    render: (s) => (
                      <>
                        <Text size="sm" fw={600}>{s.user?.name ?? 'Unknown user'}</Text>
                        <Text size="xs" c="dimmed">{branchById[s.user?.branchId]?.name ?? 'Head office'}</Text>
                      </>
                    ),
                  },
                  { key: 'role', header: 'Role', mobile: 'badge', render: (s) => <Badge color="gray">{ROLE_LABEL[roleOf(s.user)] ?? '—'}</Badge> },
                  { key: 'walkIns', header: 'Walk-ins', align: 'right', sort: (s) => s.walkIns, render: (s) => <span className="num">{s.walkIns}</span> },
                  { key: 'bills', header: 'Bills', align: 'right', sort: (s) => s.bills, render: (s) => <span className="num">{s.bills}</span> },
                  { key: 'gold', header: 'Gold', align: 'right', sort: (s) => s.gold, render: (s) => <span className="num">{grams(s.gold)}</span> },
                  { key: 'payout', header: 'Payout', align: 'right', sort: (s) => s.payout, render: (s) => <Text size="sm" fw={600} className="num">{inr(s.payout)}</Text> },
                ]}
              />
            </SectionCard>
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </>
  );
}
