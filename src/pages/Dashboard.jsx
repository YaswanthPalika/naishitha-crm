import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Anchor, Badge, Box, Button, Grid, Group, Paper, Progress, ScrollArea, SegmentedControl, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { BarChart } from '@mantine/charts';
import {
  IconAlertTriangle, IconCash, IconChartBar, IconClockHour4, IconCoins, IconFileInvoice, IconFilter,
  IconMoodEmpty, IconReceipt2, IconRefresh, IconScale, IconUserPlus, IconWalk, IconBuildingStore,
  IconCalendar, IconTrendingUp, IconPencil, IconCircleCheck, IconChecklist, IconUsersGroup,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { billsFor, inScope, isToday, rateForDay, hiddenBillNos, registerView } from '../data/selectors';
import { fmtDate, fmtDateTime, fmtTime, grams, inr, inrShort, todayKey, fromNow } from '../lib/format';
import { SALE_STATUS, TXN_TYPES } from '../config';
import { PageHeader, SectionCard, StatCard, Empty } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { karatRate, rateShare } from '../lib/rates';

/** Branch managers: today at their own branch. */
function BranchDashboard() {
  const { branchId, branch, user, can, gstOnly } = useAuth();
  const history = can('history.view');
  const navigate = useNavigate();
  const d = useData('transactions', 'visits', 'sales', 'registers', 'cash', 'recoveries', 'enquiries', 'customers', 'branches');
  const today = todayKey();

  const s = useMemo(() => {
    // Revenue figures: the GST admin's dashboard counts GST bills only.
    const txns = billsFor(inScope(d.transactions, branchId), gstOnly).filter((t) => t.status === 'paid');
    const todayTxns = txns.filter((t) => isToday(t.createdAt));
    const visits = inScope(d.visits, branchId);
    const branchesInScope = branchId ? d.branches.filter((b) => b.id === branchId) : d.branches.filter((b) => b.active);
    const hidden = hiddenBillNos(d.transactions, gstOnly);
    const cashNow = branchesInScope.reduce((sum, b) => sum + registerView(d.registers, d.cash, b.id, today, hidden).balance, 0);
    const openRegisters = branchesInScope.filter((b) => {
      const r = registerView(d.registers, d.cash, b.id, today, hidden).register;
      return r && !r.closedAt;
    }).length;
    const recovery = inScope(d.recoveries, branchId).filter((r) => r.status === 'open' || r.status === 'partial');

    const chart = [];
    if (history) {
      // Head office: last 14 days.
      for (let i = 13; i >= 0; i--) {
        const day = dayjs().subtract(i, 'day');
        const k = day.format('YYYY-MM-DD');
        const dayTxns = txns.filter((t) => dayjs(t.createdAt).format('YYYY-MM-DD') === k);
        chart.push({ day: day.format('DD MMM'), Payout: Math.round(dayTxns.reduce((s2, t) => s2 + t.amount, 0)) });
      }
    } else {
      // Branch users only see today: payout by hour of business.
      const hours = todayTxns.map((t) => dayjs(t.createdAt).hour());
      const from = Math.min(9, ...hours);
      const to = Math.max(20, ...hours);
      for (let h = from; h <= to; h++) {
        const hourTxns = todayTxns.filter((t) => dayjs(t.createdAt).hour() === h);
        chart.push({ day: dayjs().hour(h).format('h A'), Payout: Math.round(hourTxns.reduce((s2, t) => s2 + t.amount, 0)) });
      }
    }

    const perBranch = d.branches.map((b) => {
      const bt = txns.filter((t) => t.branchId === b.id);
      const reg = registerView(d.registers, d.cash, b.id, today, hidden);
      return {
        id: b.id,
        branch: b,
        todayCount: bt.filter((t) => isToday(t.createdAt)).length,
        todayPayout: bt.filter((t) => isToday(t.createdAt)).reduce((x, t) => x + t.amount, 0),
        monthPayout: bt.filter((t) => dayjs(t.createdAt).isSame(dayjs(), 'month')).reduce((x, t) => x + t.amount, 0),
        monthGold: bt.filter((t) => dayjs(t.createdAt).isSame(dayjs(), 'month')).reduce((x, t) => x + t.netWeight, 0),
        register: reg,
      };
    });

    return {
      todayTxns,
      walkIns: visits.filter((v) => isToday(v.createdAt)).length,
      goldToday: todayTxns.reduce((x, t) => x + t.netWeight, 0),
      payoutToday: todayTxns.reduce((x, t) => x + t.amount, 0),
      cashNow,
      openRegisters,
      registersExpected: branchesInScope.length,
      pendingRecovery: recovery.reduce((x, r) => x + (r.atRisk - r.recovered), 0),
      recoveryCases: recovery.length,
      awaitingApproval: inScope(d.sales, branchId).filter((x) => x.status === 'pending').length,
      followUps: inScope(d.enquiries, branchId).filter((e) => e.status === 'open' && e.followUpDate && e.followUpDate <= today).length,
      // Sales still moving (waiting for approval, approved and waiting for payment, or sent back).
      inProgress: inScope(d.sales, branchId)
        .filter((x) => ['pending', 'approved', 'rejected'].includes(x.status))
        .sort((a, b) => (b.submittedAt ?? b.createdAt).localeCompare(a.submittedAt ?? a.createdAt))
        .slice(0, 6),
      noGold: visits.filter((v) => !v.broughtGold && (history || isToday(v.createdAt))).slice(0, 5),
      chart,
      perBranch,
    };
  }, [d, branchId, today, history, gstOnly]);

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const greeting = dayjs().hour() < 12 ? 'Good morning' : dayjs().hour() < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader
        title={user.role === 'admin' ? greeting : `${greeting}, ${user.name.split(' ')[0]}`}
        subtitle={`${branch ? `${branch.name} branch` : 'All branches'} · ${dayjs().format('dddd, DD MMMM YYYY')}`}
        actions={
          <>
            <Button variant="default" leftSection={<IconFileInvoice size={16} />} component={Link} to="/estimates">
              New estimate
            </Button>
            <Button leftSection={<IconUserPlus size={16} />} component={Link} to="/walk-in">
              New walk-in
            </Button>
          </>
        }
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 2, lg: 4 }}>
          <StatCard label="Walk-ins today" value={s.walkIns} icon={IconWalk} loading={d.loading} color="blue" />
          <StatCard label="Bills today" value={s.todayTxns.length} icon={IconReceipt2} loading={d.loading} color="teal" to="/transactions" />
          <StatCard label="Gold bought today" value={grams(s.goldToday)} icon={IconScale} loading={d.loading} />
          <StatCard label="Payout today" value={inr(s.payoutToday)} icon={IconCoins} loading={d.loading} color="green" />
        </SimpleGrid>

        <SimpleGrid cols={{ base: 2, lg: 4 }}>
          <StatCard
            label="Cash in register"
            value={inr(s.cashNow)}
            icon={IconCash}
            loading={d.loading}
            color={s.openRegisters < s.registersExpected ? 'orange' : 'gold'}
            hint={`${s.openRegisters} of ${s.registersExpected} register(s) open`}
            to="/funds"
          />
          <StatCard label="Pending recovery" value={inr(s.pendingRecovery)} icon={IconAlertTriangle} color="red" loading={d.loading} hint={`${s.recoveryCases} open case(s)`} to="/recovery" />
          <StatCard label="Waiting for approval" value={s.awaitingApproval} icon={IconRefresh} color="yellow" loading={d.loading} hint="Sales sent to head office" to="/transactions" />
          <StatCard label="Follow-ups due" value={s.followUps} icon={IconClockHour4} color="violet" loading={d.loading} to="/enquiries" />
        </SimpleGrid>

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <SectionCard title={history ? 'Payout — last 14 days' : 'Payout today — by hour'} icon={IconChartBar} h="100%">
              <BarChart h={300} data={s.chart} dataKey="day" series={[{ name: 'Payout', color: 'gold.6' }]} valueFormatter={inrShort} tickLine="none" gridAxis="y" barProps={{ radius: 4 }} />
            </SectionCard>
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <SectionCard
              title="Sales in progress"
              icon={IconFilter}
              h="100%"
              padding={0}
              actions={
                <Anchor component={Link} to="/transactions" size="sm">
                  View all
                </Anchor>
              }
            >
              {s.inProgress.length === 0 ? (
                <Empty title="No sales in progress" />
              ) : (
                <Stack gap={0}>
                  {s.inProgress.map((x) => (
                    <Group key={x.id} component={Link} to={`/transactions/${x.id}`} justify="space-between" px="lg" py="sm" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-default-border)', color: 'inherit', textDecoration: 'none' }}>
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" fw={500} truncate>
                          {customerById[x.customerId]?.name ?? '—'}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {TXN_TYPES[x.txnModel]} · {fromNow(x.submittedAt ?? x.createdAt)}
                        </Text>
                      </div>
                      <Badge color={SALE_STATUS[x.status].color} variant="light">{SALE_STATUS[x.status].label}</Badge>
                    </Group>
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Grid.Col>
        </Grid>

        {!branchId && (
          <SectionCard title="Branch performance" icon={IconBuildingStore} padding={0}>
            <Table.ScrollContainer minWidth={720}>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Branch</Table.Th>
                    <Table.Th ta="right">Bills today</Table.Th>
                    <Table.Th ta="right">Payout today</Table.Th>
                    <Table.Th ta="right">Gold this month</Table.Th>
                    <Table.Th ta="right">Payout this month</Table.Th>
                    <Table.Th>Register</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {s.perBranch.map((r) => (
                    <Table.Tr key={r.id}>
                      <Table.Td>
                        <Text size="sm" fw={500}>{r.branch.name}</Text>
                        <Text size="xs" c="dimmed">{r.branch.code}{!r.branch.active && ' · inactive'}</Text>
                      </Table.Td>
                      <Table.Td ta="right" className="num">{r.todayCount}</Table.Td>
                      <Table.Td ta="right" className="num">{inr(r.todayPayout)}</Table.Td>
                      <Table.Td ta="right" className="num">{grams(r.monthGold)}</Table.Td>
                      <Table.Td ta="right" className="num">{inr(r.monthPayout)}</Table.Td>
                      <Table.Td>
                        {!r.register.register ? (
                          <Badge color="orange">Not opened</Badge>
                        ) : r.register.register.closedAt ? (
                          <Badge color="gray">Closed</Badge>
                        ) : (
                          <Badge color="green">Open · {inrShort(r.register.balance)}</Badge>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </SectionCard>
        )}

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <SectionCard
              title="Today's bills"
              icon={IconReceipt2}
              padding={0}
              actions={
                <Button variant="subtle" size="xs" component={Link} to="/transactions">
                  View all
                </Button>
              }
            >
              <DataTable
                loading={d.loading}
                rows={s.todayTxns}
                pageSize={6}
                minWidth={620}
                onRowClick={(t) => navigate(`/customers/${t.customerId}`)}
                empty={<Empty icon={IconReceipt2} title="No bills yet today" description="Bills appear here once head office approves a sale and it is paid." />}
                columns={[
                  { key: 'bill', header: 'Bill #', render: (t) => <Text className="mono">{t.billNo}</Text> },
                  { key: 'customer', header: 'Customer', render: (t) => (<><Text size="sm" fw={500}>{customerById[t.customerId]?.name}</Text><Text size="xs" c="dimmed">{customerById[t.customerId]?.mobile}</Text></>) },
                  { key: 'branch', header: 'Branch', hidden: !!branchId, render: (t) => branchById[t.branchId]?.name },
                  { key: 'type', header: 'Type', render: (t) => <Badge color="teal">{TXN_TYPES[t.type]}</Badge> },
                  { key: 'net', header: 'Net wt', align: 'right', render: (t) => <span className="num">{grams(t.netWeight)}</span> },
                  { key: 'amount', header: 'Amount', align: 'right', render: (t) => <Text fw={600} size="sm" className="num">{inr(t.amount)}</Text> },
                  { key: 'time', header: 'Time', render: (t) => fmtTime(t.createdAt) },
                ]}
              />
            </SectionCard>
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 4 }}>
            <SectionCard title={history ? 'Recent no-gold visits' : 'No-gold visits today'} icon={IconMoodEmpty} padding={0} h="100%">
              {s.noGold.length === 0 ? (
                <Empty title="No no-gold visits" />
              ) : (
                <Stack gap={0}>
                  {s.noGold.map((v) => (
                    <Group key={v.id} justify="space-between" px="lg" py="sm" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
                      <div style={{ minWidth: 0 }}>
                        <Anchor component={Link} to={`/customers/${v.customerId}`} size="sm" fw={500}>
                          {customerById[v.customerId]?.name ?? 'Unknown'}
                        </Anchor>
                        <Text size="xs" c="dimmed">
                          {fmtDateTime(v.createdAt)}
                          {!branchId && ` · ${branchById[v.branchId]?.name}`}
                        </Text>
                      </div>
                      <Badge color={v.noGoldReason ? 'orange' : 'gray'}>{v.noGoldReason || 'Enquiry'}</Badge>
                    </Group>
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Grid.Col>
        </Grid>
      </Stack>
    </>
  );
}

// ───────────────────────────── Head office ─────────────────────────────

const PERIODS = {
  today: { label: 'Today', range: () => [todayKey(), todayKey()] },
  yesterday: { label: 'Yesterday', range: () => { const y = dayjs().subtract(1, 'day').format('YYYY-MM-DD'); return [y, y]; } },
  week: { label: 'This week', range: () => [dayjs().startOf('week').format('YYYY-MM-DD'), todayKey()] },
  month: { label: 'This month', range: () => [dayjs().startOf('month').format('YYYY-MM-DD'), todayKey()] },
  last: {
    label: 'Last month',
    range: () => [dayjs().subtract(1, 'month').startOf('month').format('YYYY-MM-DD'), dayjs().subtract(1, 'month').endOf('month').format('YYYY-MM-DD')],
  },
};

const KARAT_CARDS = [
  { label: '24K', purity: 99.99 },
  { label: '22K', purity: 91.67 },
  { label: '18K', purity: 75 },
  { label: '14K', purity: 58.33 },
];

const dayOf = (iso) => dayjs(iso).format('YYYY-MM-DD');
const within = (iso, [from, to]) => {
  if (!iso) return false;
  const k = dayOf(iso);
  return (!from || k >= from) && (!to || k <= to);
};

function rangeLabel(period, range) {
  if (period !== 'custom') return PERIODS[period].label;
  const [a, b] = range;
  if (!a) return 'Custom range';
  return a === b || !b ? fmtDate(a) : `${dayjs(a).format('DD MMM')} – ${dayjs(b).format('DD MMM YYYY')}`;
}

function HeadOfficeDashboard() {
  const { branchId, branch, gstOnly } = useAuth();
  const navigate = useNavigate();
  const d = useData('transactions', 'visits', 'estimates', 'customers', 'branches', 'rates', 'sales', 'users');
  const [period, setPeriod] = useState('today');
  const [custom, setCustom] = useState([todayKey(), todayKey()]);
  const range = period === 'custom' ? custom : PERIODS[period].range();
  const label = rangeLabel(period, range);
  const rangeKey = range.join('|');

  const s = useMemo(() => {
    const range = rangeKey.split('|').map((x) => x || null);
    const paid = billsFor(inScope(d.transactions, branchId), gstOnly).filter((t) => t.status === 'paid' && within(t.createdAt, range));
    const visits = inScope(d.visits, branchId).filter((v) => within(v.createdAt, range));
    const sum = (rows, f) => rows.reduce((x, r) => x + (Number(f(r)) || 0), 0);
    const branches = (branchId ? d.branches.filter((b) => b.id === branchId) : d.branches).map((b) => {
      const bt = paid.filter((t) => t.branchId === b.id);
      return { id: b.id, branch: b, bills: bt.length, gold: sum(bt, (t) => t.netWeight), payout: sum(bt, (t) => t.amount), margin: sum(bt, (t) => t.marginAmount) };
    });
    // Staff ranking for the period: bills each person made and the payout value.
    const staff = Object.values(
      paid.reduce((m, t) => {
        const k = t.createdBy ?? 'unknown';
        m[k] ??= { id: k, bills: 0, payout: 0, gold: 0 };
        m[k].bills += 1;
        m[k].payout += Number(t.amount) || 0;
        m[k].gold += Number(t.netWeight) || 0;
        return m;
      }, {}),
    ).sort((a, b) => b.payout - a.payout);
    const noGold = visits.filter((v) => !v.broughtGold);
    const reasons = Object.entries(
      noGold.reduce((m, v) => {
        const k = v.noGoldReason || 'Enquiry only';
        m[k] = (m[k] ?? 0) + 1;
        return m;
      }, {}),
    ).sort((a, b) => b[1] - a[1]);
    return {
      paid: [...paid].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      deals: paid.length,
      walkIns: visits.length,
      payout: sum(paid, (t) => t.amount),
      margin: sum(paid, (t) => t.marginAmount),
      gold: sum(paid, (t) => t.netWeight),
      pendingApprovals: inScope(d.sales, branchId).filter((x) => x.status === 'pending').length,
      staff,
      estimates: inScope(d.estimates, branchId).filter((e) => within(e.createdAt, range)).length,
      branches,
      reasons,
      noGoldCount: noGold.length,
    };
  }, [d, branchId, gstOnly, rangeKey]);

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const rate = rateForDay(d.rates, todayKey());
  const rateIsToday = rate?.date === todayKey();

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={`${branch ? `${branch.name} branch` : 'All branches'} · ${label}`}
      />

      <Stack gap="lg">
        <Paper withBorder p="xs" radius="md">
          <Group gap="xs" wrap="wrap" justify="space-between">
            <ScrollArea type="never" style={{ maxWidth: '100%' }}>
              <SegmentedControl
                size="sm"
                value={period}
                onChange={setPeriod}
                data={[...Object.entries(PERIODS).map(([value, p]) => ({ value, label: p.label })), { value: 'custom', label: 'Custom' }]}
              />
            </ScrollArea>
            {period === 'custom' && (
              <DatePickerInput
                type="range"
                size="sm"
                leftSection={<IconCalendar size={16} />}
                value={custom}
                onChange={(v) => setCustom(v)}
                maxDate={todayKey()}
                valueFormat="DD MMM YYYY"
                placeholder="Pick dates"
                w={{ base: '100%', sm: 280 }}
                aria-label="Custom date range"
              />
            )}
          </Group>
        </Paper>

        <SimpleGrid cols={{ base: 2, sm: 3, lg: 4 }}>
          <StatCard label="Deals closed" value={s.deals} icon={IconReceipt2} color="teal" hint={label} loading={d.loading} to="/transactions" />
          <StatCard label="Walk-ins" value={s.walkIns} icon={IconWalk} color="blue" hint={label} loading={d.loading} />
          <StatCard label="Total payout" value={inr(s.payout)} icon={IconCoins} color="green" hint={label} loading={d.loading} />
          {!gstOnly && <StatCard label="Margin earned" value={inr(s.margin)} icon={IconTrendingUp} color="gold" hint={label} loading={d.loading} />}
          <StatCard label="Gold purchased" value={grams(s.gold)} icon={IconScale} hint={label} loading={d.loading} />
          <StatCard label="Waiting for approval" value={s.pendingApprovals} icon={IconChecklist} color="orange" hint="Sales from branches" loading={d.loading} to="/admin/approvals" />
          <StatCard label="Estimates issued" value={s.estimates} icon={IconFileInvoice} color="violet" hint={label} loading={d.loading} to="/estimates" />
        </SimpleGrid>

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, lg: 7 }}>
            <SectionCard title={`Branch performance · ${label}`} icon={IconBuildingStore} padding={0} h="100%">
              <DataTable
                loading={d.loading}
                rows={s.branches}
                pageSize={10}
                minWidth={520}
                initialSort={{ key: 'payout', dir: 'desc' }}
                columns={[
                  {
                    key: 'branch',
                    header: 'Branch',
                    mobile: 'title',
                    sort: (r) => r.branch.name,
                    render: (r) => (
                      <Group gap={6} wrap="nowrap">
                        <Text size="sm" fw={600}>{r.branch.name}</Text>
                        <Badge size="sm" color="gray" variant="light">{r.branch.code}</Badge>
                      </Group>
                    ),
                  },
                  { key: 'bills', header: 'Bills', align: 'right', sort: (r) => r.bills, render: (r) => <span className="num">{r.bills}</span> },
                  { key: 'gold', header: 'Gold', align: 'right', sort: (r) => r.gold, render: (r) => <span className="num">{grams(r.gold)}</span> },
                  { key: 'payout', header: 'Payout', align: 'right', sort: (r) => r.payout, render: (r) => <Text size="sm" fw={600} className="num">{inr(r.payout)}</Text> },
                  { key: 'margin', header: 'Margin', align: 'right', hidden: gstOnly, sort: (r) => r.margin, render: (r) => <Text size="sm" c="green.8" className="num">{inr(r.margin)}</Text> },
                ]}
                empty={<Empty icon={IconBuildingStore} title="No branches" />}
              />
            </SectionCard>
          </Grid.Col>
          <Grid.Col span={{ base: 12, lg: 5 }}>
            <GoldRateCard rate={rate} isToday={rateIsToday} />
          </Grid.Col>
        </Grid>

        <SectionCard
          title={`Recent transactions · ${label}`}
          icon={IconReceipt2}
          padding={0}
          actions={
            <Button variant="subtle" size="xs" component={Link} to="/transactions">
              View all
            </Button>
          }
        >
          <DataTable
            loading={d.loading}
            rows={s.paid}
            pageSize={8}
            minWidth={640}
            onRowClick={(t) => navigate(`/customers/${t.customerId}`)}
            empty={<Empty icon={IconReceipt2} title="No bills in this period" />}
            columns={[
              { key: 'bill', header: 'Bill #', mobile: 'title', render: (t) => <Text className="mono" fw={600}>{t.billNo}</Text> },
              { key: 'customer', header: 'Customer', render: (t) => customerById[t.customerId]?.name ?? '—' },
              { key: 'branch', header: 'Branch', hidden: !!branchId, render: (t) => branchById[t.branchId]?.code ?? '—' },
              { key: 'type', header: 'Type', mobile: 'badge', render: (t) => <Badge color={t.type === 'pledge_release' ? 'red' : 'teal'}>{TXN_TYPES[t.type]}</Badge> },
              { key: 'time', header: 'Date', render: (t) => fmtDateTime(t.createdAt) },
              { key: 'amount', header: 'Amount', align: 'right', render: (t) => <Text fw={600} size="sm" className="num">{inr(t.amount)}</Text> },
            ]}
          />
        </SectionCard>

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, md: 6 }}>
            <SectionCard title={`No-gold reasons · ${label}`} icon={IconMoodEmpty} h="100%">
              {s.reasons.length === 0 ? (
                <Empty icon={IconCircleCheck} title="No no-gold visits in this period" />
              ) : (
                <Stack gap="sm">
                  {s.reasons.map(([reason, count]) => (
                    <div key={reason}>
                      <Group justify="space-between" mb={4}>
                        <Text size="sm">{reason}</Text>
                        <Text size="sm" fw={600} className="num">{count}</Text>
                      </Group>
                      <Progress value={(count / s.noGoldCount) * 100} color="orange" size="sm" radius="xl" />
                    </div>
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>
            <SectionCard
              title={`Top performers · ${label}`}
              icon={IconUsersGroup}
              h="100%"
              actions={
                <Anchor component={Link} to="/admin/users" size="sm">
                  All users
                </Anchor>
              }
            >
              {s.staff.length === 0 ? (
                <Empty icon={IconUsersGroup} title="No bills in this period" />
              ) : (
                <Stack gap="sm">
                  {s.staff.slice(0, 6).map((st, i) => (
                    <div key={st.id}>
                      <Group justify="space-between" mb={4} wrap="nowrap">
                        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
                          <Badge size="sm" variant={i === 0 ? 'filled' : 'light'} color="gold" circle>{i + 1}</Badge>
                          <div style={{ minWidth: 0 }}>
                            <Text size="sm" fw={500} truncate>{userById[st.id]?.name ?? 'Unknown'}</Text>
                            <Text size="xs" c="dimmed">{branchById[userById[st.id]?.branchId]?.name ?? 'Head office'} · {st.bills} bill{st.bills === 1 ? '' : 's'} · {grams(st.gold)}</Text>
                          </div>
                        </Group>
                        <Text size="sm" fw={600} className="num">{inr(st.payout)}</Text>
                      </Group>
                      <Progress value={(st.payout / s.staff[0].payout) * 100} color="gold" size="sm" radius="xl" />
                    </div>
                  ))}
                </Stack>
              )}
            </SectionCard>
          </Grid.Col>
        </Grid>
      </Stack>
    </>
  );
}

function GoldRateCard({ rate, isToday }) {
  const cash = Number(rate?.cash) || 0;
  return (
    <Paper p="lg" radius="md" h="100%" className="rate-card" style={{ background: 'linear-gradient(135deg, #1f1b2e 0%, #2b2238 100%)', color: '#fff' }}>
      <Group justify="space-between" mb="md" wrap="nowrap">
        <Group gap={8} wrap="nowrap">
          <IconCoins size={18} color="var(--mantine-color-gold-4)" />
          <Text fw={600} c="gold.3">Today's gold rate</Text>
        </Group>
        {!isToday && <Badge color="red" variant="filled">Not set today</Badge>}
      </Group>
      <SimpleGrid cols={2} spacing="sm">
        {KARAT_CARDS.map((k) => (
          <Box key={k.label} p="sm" style={{ borderRadius: 8, background: 'rgb(255 255 255 / 7%)', textAlign: 'center' }}>
            <Text fw={700} c="gold.4">{k.label}</Text>
            <Text size="xs" c="gray.4">{rateShare(k.purity)}%</Text>
            <Text fw={700} fz={{ base: 'sm', sm: 'md' }} className="num">{cash ? `${inr(karatRate(cash, k.purity))}/g` : '—'}</Text>
          </Box>
        ))}
      </SimpleGrid>
      <Text size="xs" c="gray.5" mt="sm">
        {rate ? `Set ${fmtDateTime(rate.updatedAt ?? rate.createdAt)}${isToday ? '' : ` (rate of ${fmtDate(rate.date)})`}` : 'No rate has been set yet.'}
      </Text>
      <Button component={Link} to="/settings" fullWidth mt="md" color="gold" leftSection={<IconPencil size={16} />}>
        Update rate
      </Button>
    </Paper>
  );
}

export default function Dashboard() {
  const { can } = useAuth();
  return can('branches.manage') ? <HeadOfficeDashboard /> : <BranchDashboard />;
}
