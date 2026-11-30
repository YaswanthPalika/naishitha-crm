import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Alert, Badge, Button, Grid, Group, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconAlertTriangle, IconArrowRight, IconCalendar, IconCalendarMonth, IconCashRegister } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../data/hooks';
import { registerSummary } from '../../data/selectors';
import { fmtDate, inr, todayKey } from '../../lib/format';
import { DataTable } from '../../components/DataTable';
import { Empty, PageHeader, SectionCard } from '../../components/ui';

function statusBadge(r) {
  if (!r.register) return <Badge color="orange">Not opened</Badge>;
  if (r.register.closedAt) return <Badge color="gray">Closed</Badge>;
  return <Badge color="green">Open</Badge>;
}

function GlanceRow({ label, value, color }) {
  return (
    <Group justify="space-between" py={6} style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
      <Text size="sm" c="dimmed">{label}</Text>
      <Text size="sm" fw={700} c={color} className="num">{value}</Text>
    </Group>
  );
}

export default function CashRegister() {
  const { branchId: scopeBranch, setScope } = useAuth();
  const d = useData('branches', 'registers', 'cash');
  const navigate = useNavigate();
  const [picked, setPicked] = useState(todayKey());
  const day = picked ? dayjs(picked).format('YYYY-MM-DD') : todayKey();

  const s = useMemo(() => {
    const branches = d.branches.filter((b) => (scopeBranch ? b.id === scopeBranch : b.active));
    const rows = branches.map((b) => {
      const sum = registerSummary(d.registers, d.cash, b.id, day);
      const payouts = sum.entries.filter((e) => e.kind === 'out' && e.category === 'payout');
      const counted = sum.register?.closingCounted;
      return {
        id: b.id,
        branch: b,
        ...sum,
        payoutCount: payouts.length,
        actual: counted ?? null,
        variance: counted != null ? Math.round((counted - sum.balance) * 100) / 100 : null,
      };
    });
    const opened = rows.filter((r) => r.register);
    const month = dayjs(day).format('YYYY-MM');
    const monthRows = d.registers
      .filter((r) => r.date.startsWith(month) && (!scopeBranch || r.branchId === scopeBranch))
      .map((r) => {
        const sum = registerSummary(d.registers, d.cash, r.branchId, r.date);
        return { id: r.id, date: r.date, branch: d.branches.find((b) => b.id === r.branchId), cashOut: sum.cashOut, register: r };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
    return {
      rows,
      notOpened: rows.filter((r) => !r.register).map((r) => r.branch.name),
      opening: opened.reduce((x, r) => x + r.opening, 0),
      paidOut: opened.reduce((x, r) => x + r.cashOut, 0),
      expected: opened.reduce((x, r) => x + r.balance, 0),
      open: opened.filter((r) => !r.register.closedAt).length,
      closed: opened.filter((r) => r.register.closedAt).length,
      monthRows,
    };
  }, [d.branches, d.registers, d.cash, day, scopeBranch]);

  const goToFunds = (id) => {
    setScope(id);
    navigate('/funds');
  };

  return (
    <>
      <PageHeader
        title="Cash register"
        subtitle="Every branch's cash drawer for one day. Registers are opened and closed from Funds."
        actions={
          <DatePickerInput
            aria-label="Day"
            leftSection={<IconCalendar size={16} />}
            value={picked}
            onChange={(v) => setPicked(v || todayKey())}
            maxDate={todayKey()}
            valueFormat="DD MMM YYYY"
            w={{ base: '100%', xs: 190 }}
          />
        }
      />

      <Stack gap="lg">
        {s.notOpened.length > 0 && (
          <Alert color="orange" icon={<IconAlertTriangle size={18} />} title={`No register opened on ${fmtDate(day)}`}>
            {s.notOpened.join(', ')}
          </Alert>
        )}

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <SectionCard title={`Registers · ${fmtDate(day)}`} icon={IconCashRegister} padding={0}>
              <DataTable
                loading={d.loading}
                rows={s.rows}
                minWidth={820}
                pageSize={20}
                onRowClick={(r) => goToFunds(r.id)}
                empty={<Empty icon={IconCashRegister} title="No branches" />}
                columns={[
                  { key: 'branch', header: 'Branch', mobile: 'title', render: (r) => <Text size="sm" fw={600}>{r.branch.name}</Text> },
                  { key: 'status', header: 'Status', mobile: 'badge', render: statusBadge },
                  { key: 'opening', header: 'Opening', align: 'right', render: (r) => (r.register ? <span className="num">{inr(r.opening)}</span> : '—') },
                  {
                    key: 'out',
                    header: 'Cash paid out',
                    align: 'right',
                    render: (r) =>
                      r.register ? (
                        <Text size="sm" c="red.7" className="num">
                          {inr(r.cashOut)}
                          {r.payoutCount > 0 && <Text span size="xs" c="dimmed"> · {r.payoutCount} bill{r.payoutCount === 1 ? '' : 's'}</Text>}
                        </Text>
                      ) : '—',
                  },
                  { key: 'expected', header: 'Expected closing', align: 'right', render: (r) => (r.register ? <Text size="sm" fw={600} className="num">{inr(r.balance)}</Text> : '—') },
                  { key: 'actual', header: 'Actual closing', align: 'right', render: (r) => (r.actual != null ? <span className="num">{inr(r.actual)}</span> : '—') },
                  {
                    key: 'variance',
                    header: 'Variance',
                    align: 'right',
                    render: (r) =>
                      r.variance == null ? '—' : (
                        <Text size="sm" fw={600} c={Math.abs(r.variance) < 0.01 ? 'green.7' : 'red.7'} className="num">
                          {r.variance > 0 ? '+' : ''}{inr(r.variance)}
                        </Text>
                      ),
                  },
                  {
                    key: 'go',
                    header: '',
                    align: 'right',
                    render: (r) => (
                      <Button size="xs" variant="light" rightSection={<IconArrowRight size={14} />} onClick={(e) => { e.stopPropagation(); goToFunds(r.id); }}>
                        Funds
                      </Button>
                    ),
                  },
                ]}
              />
            </SectionCard>
          </Grid.Col>

          <Grid.Col span={{ base: 12, lg: 4 }}>
            <Stack gap="lg">
              <Paper p="md" radius="md" bg="dark.7" c="white">
                <Text fw={700} mb="xs" c="gold.4">At a glance</Text>
                <SimpleGrid cols={1} spacing={0}>
                  <GlanceRow label="Total opening cash" value={inr(s.opening)} color="white" />
                  <GlanceRow label="Cash paid out" value={`− ${inr(s.paidOut)}`} color="red.4" />
                  <GlanceRow label="Expected in drawers" value={inr(s.expected)} color="green.4" />
                  <Group justify="space-between" py={6}>
                    <Text size="sm" c="dimmed">Open / closed</Text>
                    <Group gap={4}>
                      <Badge color="yellow" variant="filled">{s.open} open</Badge>
                      <Badge color="green" variant="filled">{s.closed} closed</Badge>
                    </Group>
                  </Group>
                </SimpleGrid>
              </Paper>

              <SectionCard title={dayjs(day).format('MMMM YYYY')} icon={IconCalendarMonth} padding={0}>
                <DataTable
                  loading={d.loading}
                  rows={s.monthRows}
                  minWidth={360}
                  pageSize={8}
                  onRowClick={(r) => setPicked(r.date)}
                  empty={<Empty icon={IconCalendarMonth} title="No registers this month" />}
                  columns={[
                    { key: 'date', header: 'Date', mobile: 'title', render: (r) => dayjs(r.date).format('DD MMM') },
                    { key: 'branch', header: 'Branch', render: (r) => r.branch?.name ?? '—' },
                    { key: 'out', header: 'Cash out', align: 'right', render: (r) => <span className="num">{inr(r.cashOut)}</span> },
                    { key: 'status', header: 'Status', mobile: 'badge', render: (r) => statusBadge(r) },
                  ]}
                />
              </SectionCard>
            </Stack>
          </Grid.Col>
        </Grid>
      </Stack>
    </>
  );
}
