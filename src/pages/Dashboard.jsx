import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Anchor, Badge, Button, Grid, Group, SimpleGrid, Stack, Table, Text } from '@mantine/core';
import { BarChart } from '@mantine/charts';
import {
  IconAlertTriangle, IconCash, IconChartBar, IconClockHour4, IconCoins, IconFileInvoice, IconFilter,
  IconMoodEmpty, IconReceipt2, IconRefresh, IconScale, IconUserPlus, IconWalk, IconBuildingStore,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { inScope, isToday, registerSummary } from '../data/selectors';
import { fmtDateTime, fmtTime, grams, inr, inrShort, todayKey, fromNow } from '../lib/format';
import { TXN_TYPES, leadStatus } from '../config';
import { PageHeader, SectionCard, StatCard, Empty } from '../components/ui';
import { DataTable } from '../components/DataTable';

export default function Dashboard() {
  const { branchId, branch, user, can } = useAuth();
  const history = can('history.view');
  const navigate = useNavigate();
  const d = useData('transactions', 'visits', 'leads', 'registers', 'cash', 'recoveries', 'renewals', 'enquiries', 'customers', 'branches');
  const today = todayKey();

  const s = useMemo(() => {
    const txns = inScope(d.transactions, branchId).filter((t) => t.status === 'paid');
    const todayTxns = txns.filter((t) => isToday(t.createdAt));
    const visits = inScope(d.visits, branchId);
    const branchesInScope = branchId ? d.branches.filter((b) => b.id === branchId) : d.branches.filter((b) => b.active);
    const cashNow = branchesInScope.reduce((sum, b) => sum + registerSummary(d.registers, d.cash, b.id, today).balance, 0);
    const openRegisters = branchesInScope.filter((b) => {
      const r = registerSummary(d.registers, d.cash, b.id, today).register;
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
      const reg = registerSummary(d.registers, d.cash, b.id, today);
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
      pendingRenewals: inScope(d.renewals, branchId).filter((r) => r.status === 'pending').length,
      followUps: inScope(d.enquiries, branchId).filter((e) => e.status === 'open' && e.followUpDate && e.followUpDate <= today).length,
      leads: inScope(d.leads, branchId)
        .filter((l) => ['new', 'hot', 'warm', 'appointment'].includes(l.status))
        .sort((a, b) => ['hot', 'appointment', 'warm', 'new'].indexOf(a.status) - ['hot', 'appointment', 'warm', 'new'].indexOf(b.status) || b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 6),
      noGold: visits.filter((v) => !v.broughtGold && (history || isToday(v.createdAt))).slice(0, 5),
      chart,
      perBranch,
    };
  }, [d, branchId, today, history]);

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
          <StatCard label="Renewals awaiting approval" value={s.pendingRenewals} icon={IconRefresh} color="yellow" loading={d.loading} to="/renewals" />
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
              title="Leads to work on"
              icon={IconFilter}
              h="100%"
              padding={0}
              actions={
                <Anchor component={Link} to="/leads" size="sm">
                  View all
                </Anchor>
              }
            >
              {s.leads.length === 0 ? (
                <Empty title="No open leads" />
              ) : (
                <Stack gap={0}>
                  {s.leads.map((l) => (
                    <Group key={l.id} justify="space-between" px="lg" py="sm" wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" fw={500} truncate>
                          {l.name}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {l.mobile} · {l.status === 'appointment' && l.appointmentAt ? `Appt ${dayjs(l.appointmentAt).format('DD MMM, hh:mm A')}` : fromNow(l.updatedAt)}
                        </Text>
                      </div>
                      <Badge color={leadStatus(l.status).color}>{leadStatus(l.status).label}</Badge>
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
                empty={<Empty icon={IconReceipt2} title="No bills yet today" description="Bills appear here once an estimate is converted." />}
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
