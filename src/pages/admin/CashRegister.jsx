import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  ActionIcon, Alert, Badge, Box, Button, Divider, Drawer, Grid, Group, Paper, Progress, ScrollArea, SegmentedControl, SimpleGrid, Stack, Text, Tooltip, UnstyledButton,
} from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import {
  IconAlertTriangle, IconArrowRight, IconCalendar, IconCalendarMonth, IconCashRegister, IconChevronLeft, IconChevronRight, IconClock, IconEqual, IconLock,
  IconLayoutGrid, IconList, IconMinus, IconPlus, IconUser,
} from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../data/hooks';
import { hiddenBillNos, registerView } from '../../data/selectors';
import { fmtDate, fmtTime, inr, todayKey } from '../../lib/format';
import { CASH_CATEGORIES } from '../../config';
import { DataTable } from '../../components/DataTable';
import { Empty, PageHeader, SectionCard } from '../../components/ui';

const r2 = (n) => Math.round(n * 100) / 100;
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const viewSummary = registerView;

/** open | closed | short | excess | none */
const stateOf = (r) => (!r.register ? 'none' : !r.register.closedAt ? 'open' : r.variance != null && r.variance < -0.009 ? 'short' : r.variance != null && r.variance > 0.009 ? 'excess' : 'closed');
const STATE = {
  open: { label: 'Open', color: 'green' },
  closed: { label: 'Closed · matches', color: 'gray' },
  short: { label: 'Closed · short', color: 'red' },
  excess: { label: 'Closed · excess', color: 'orange' },
  none: { label: 'Not opened', color: 'orange' },
};

function Variance({ value, size = 'sm' }) {
  if (value == null) return <Text size={size} c="dimmed">—</Text>;
  if (Math.abs(value) < 0.01) return <Text size={size} fw={600} c="green.7">Matches</Text>;
  return <Text size={size} fw={700} c={value < 0 ? 'red.7' : 'orange.7'} className="num">{value < 0 ? 'Short ' : 'Excess '}{inr(Math.abs(value))}</Text>;
}

/** Opening → + in → − out → = expected, as one readable line. */
function FlowStep({ icon: Icon, label, value, color, strong }) {
  return (
    <Box className="cr-flow-step">
      <Group gap={6} wrap="nowrap">
        {Icon && <Icon size={14} color={color ? `var(--mantine-color-${color}-6)` : 'var(--mantine-color-dimmed)'} />}
        <Text size="xs" c="dimmed" tt="uppercase" fw={600} lts={0.3}>{label}</Text>
      </Group>
      <Text fz={strong ? 26 : 20} fw={strong ? 800 : 700} c={color ? `${color}.7` : undefined} className="num" lh={1.2}>{value}</Text>
    </Box>
  );
}

function BranchCard({ r, userById, hideBalance, onOpen }) {
  const st = stateOf(r);
  const total = r.cashIn + r.cashOut;
  return (
    <UnstyledButton onClick={onOpen} className="cr-card" data-state={st}>
      <Group justify="space-between" wrap="nowrap" mb={4}>
        <Text fw={700} truncate>{r.branch.name}</Text>
        <Badge size="sm" variant="light" color={STATE[st].color}>{STATE[st].label}</Badge>
      </Group>
      <Text size="xs" c="dimmed" mb="sm" truncate>
        {r.register
          ? <>Opened {fmtTime(r.register.openedAt)} · {userById[r.register.openedBy]?.name ?? '—'}{r.register.closedAt ? ` · closed ${fmtTime(r.register.closedAt)}` : ''}</>
          : 'No register opened this day'}
      </Text>
      {r.register ? (
        <>
          <SimpleGrid cols={3} spacing={6}>
            <div><Text size="10px" c="dimmed" tt="uppercase" fw={600}>Opening</Text><Text size="sm" fw={600} className="num">{inr(r.opening)}</Text></div>
            <div><Text size="10px" c="dimmed" tt="uppercase" fw={600}>In</Text><Text size="sm" fw={600} c="green.7" className="num">+{inr(r.cashIn)}</Text></div>
            <div><Text size="10px" c="dimmed" tt="uppercase" fw={600}>Out</Text><Text size="sm" fw={600} c="red.7" className="num">−{inr(r.cashOut)}</Text></div>
          </SimpleGrid>
          <Progress.Root size={6} mt="sm" radius="xl">
            {total > 0 && <Progress.Section value={(r.cashIn / total) * 100} color="green.5" />}
            {total > 0 && <Progress.Section value={(r.cashOut / total) * 100} color="red.4" />}
          </Progress.Root>
          <Divider my="sm" />
          <Group justify="space-between" wrap="nowrap">
            {hideBalance ? (
              <Text size="xs" c="dimmed">{r.entries.length} entr{r.entries.length === 1 ? 'y' : 'ies'}</Text>
            ) : (
              <div>
                <Text size="10px" c="dimmed" tt="uppercase" fw={600}>{r.register.closedAt ? 'Counted' : 'In drawer now'}</Text>
                <Text fw={800} className="num">{inr(r.register.closedAt && r.actual != null ? r.actual : r.balance)}</Text>
              </div>
            )}
            {r.register.closedAt && !hideBalance ? <Variance value={r.variance} size="sm" /> : (
              <Group gap={4} c="dimmed"><Text size="xs">Details</Text><IconArrowRight size={14} /></Group>
            )}
          </Group>
        </>
      ) : (
        <Text size="sm" c="orange.8" fw={500}>Ask the branch manager to open the register in Funds.</Text>
      )}
    </UnstyledButton>
  );
}

function BranchDayDrawer({ row, day, userById, hideBalance, onClose, onManage }) {
  const phone = useMediaQuery('(max-width: 48em)');
  const [kind, setKind] = useState('all');
  const entries = useMemo(() => {
    if (!row) return [];
    let bal = row.opening;
    const after = {};
    [...row.entries].reverse().forEach((e) => {
      bal += e.kind === 'in' ? e.amount : -e.amount;
      after[e.id] = bal;
    });
    return row.entries.map((e) => ({ ...e, after: after[e.id] }));
  }, [row]);
  const byCategory = useMemo(() => {
    const m = {};
    entries.forEach((e) => {
      const k = `${e.kind}:${e.category}`;
      (m[k] ??= { kind: e.kind, category: e.category, total: 0, count: 0 }).total += e.amount;
      m[k].count += 1;
    });
    return Object.values(m).sort((a, b) => b.total - a.total);
  }, [entries]);
  const shown = entries.filter((e) => kind === 'all' || e.kind === kind);

  return (
    <Drawer
      opened={!!row}
      onClose={onClose}
      position="right"
      size={phone ? '100%' : 'lg'}
      title={row && (
        <div>
          <Text fw={700}>{row.branch.name}</Text>
          <Text size="xs" c="dimmed">{dayjs(day).format('dddd, DD MMM YYYY')}</Text>
        </div>
      )}
    >
      {row && (
        <Stack gap="md">
          {!row.register ? (
            <Alert color="orange" icon={<IconAlertTriangle size={18} />}>No register was opened at this branch on {fmtDate(day)}.</Alert>
          ) : (
            <>
              <Paper withBorder radius="md" p="sm">
                <Stack gap={6}>
                  <Group gap={6}><IconClock size={14} color="var(--mantine-color-dimmed)" /><Text size="sm">Opened {fmtTime(row.register.openedAt)} by <b>{userById[row.register.openedBy]?.name ?? '—'}</b></Text></Group>
                  <Group gap={6}>
                    <IconLock size={14} color="var(--mantine-color-dimmed)" />
                    <Text size="sm">{row.register.closedAt ? <>Closed {fmtTime(row.register.closedAt)} by <b>{userById[row.register.closedBy]?.name ?? '—'}</b></> : 'Still open'}</Text>
                  </Group>
                  {row.register.notes && <Text size="xs" c="dimmed">Note: {row.register.notes}</Text>}
                </Stack>
              </Paper>
              <SimpleGrid cols={2} spacing="xs">
                {[
                  ['Opening', inr(row.opening)],
                  ['Cash in', `+${inr(row.cashIn)}`, 'green.7'],
                  ['Cash out', `−${inr(row.cashOut)}`, 'red.7'],
                  ...(hideBalance ? [] : [['Expected closing', inr(row.balance)]]),
                  ...(row.register.closedAt ? [['Counted', inr(row.actual)]] : []),
                ].map(([k, v, c]) => (
                  <Paper key={k} withBorder p="xs" radius="md">
                    <Text size="xs" c="dimmed">{k}</Text>
                    <Text size="sm" fw={700} c={c} className="num">{v}</Text>
                  </Paper>
                ))}
                {row.register.closedAt && !hideBalance && (
                  <Paper withBorder p="xs" radius="md"><Text size="xs" c="dimmed">Variance</Text><Variance value={row.variance} /></Paper>
                )}
              </SimpleGrid>
            </>
          )}

          {byCategory.length > 0 && (
            <SectionCard title="Where the money went" padding="sm">
              <Stack gap={6}>
                {byCategory.map((c) => (
                  <Group key={`${c.kind}${c.category}`} justify="space-between" wrap="nowrap">
                    <Text size="sm">{CASH_CATEGORIES[c.category]?.label ?? c.category} <Text span size="xs" c="dimmed">× {c.count}</Text></Text>
                    <Text size="sm" fw={600} c={c.kind === 'in' ? 'green.7' : 'red.7'} className="num">{c.kind === 'in' ? '+' : '−'}{inr(c.total)}</Text>
                  </Group>
                ))}
              </Stack>
            </SectionCard>
          )}

          <div>
            <Group justify="space-between" mb="xs">
              <Text fw={600}>Entries</Text>
              <SegmentedControl size="xs" value={kind} onChange={setKind} data={[{ value: 'all', label: `All ${entries.length}` }, { value: 'in', label: 'In' }, { value: 'out', label: 'Out' }]} />
            </Group>
            {shown.length === 0 ? <Empty icon={IconCashRegister} title="No cash entries" /> : (
              <Stack gap={0} className="cr-entries">
                {shown.map((e) => (
                  <Group key={e.id} justify="space-between" wrap="nowrap" py={8} className="cr-entry">
                    <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                      <ActionIcon variant="light" radius="xl" size="md" color={e.kind === 'in' ? 'green' : 'red'} component="span">
                        {e.kind === 'in' ? <IconPlus size={14} /> : <IconMinus size={14} />}
                      </ActionIcon>
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" fw={600} truncate>{CASH_CATEGORIES[e.category]?.label ?? e.category}</Text>
                        <Text size="xs" c="dimmed" truncate>{fmtTime(e.createdAt)} · {userById[e.createdBy]?.name ?? '—'}{[e.note, e.ref].filter(Boolean).length ? ` · ${[e.note, e.ref].filter(Boolean).join(' · ')}` : ''}</Text>
                      </div>
                    </Group>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <Text size="sm" fw={700} c={e.kind === 'in' ? 'green.7' : 'red.7'} className="num">{e.kind === 'in' ? '+' : '−'}{inr(e.amount)}</Text>
                      {!hideBalance && <Text size="xs" c="dimmed" className="num">{inr(e.after)}</Text>}
                    </div>
                  </Group>
                ))}
              </Stack>
            )}
          </div>

          <Button rightSection={<IconArrowRight size={16} />} onClick={() => onManage(row.id)}>Manage in Funds</Button>
        </Stack>
      )}
    </Drawer>
  );
}

/** ‹ day › picker. `compact` is the PC version that sits in the page header. */
function DayNav({ day, today, setDay, shift, compact }) {
  const isTodayView = day === today;
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <ActionIcon variant="default" size={compact ? 'input-sm' : 'lg'} aria-label="Previous day" onClick={() => shift(-1)}><IconChevronLeft size={18} /></ActionIcon>
      <DatePickerInput
        aria-label="Day"
        variant={compact ? 'default' : 'unstyled'}
        leftSection={<IconCalendar size={16} />}
        value={day}
        onChange={(v) => setDay(v || today)}
        maxDate={today}
        valueFormat="ddd, DD MMM YYYY"
        styles={{ input: { fontWeight: 700, textAlign: compact ? undefined : 'center' } }}
        style={compact ? { width: 200 } : { flex: 1, maxWidth: 260 }}
      />
      <ActionIcon variant="default" size={compact ? 'input-sm' : 'lg'} aria-label="Next day" disabled={isTodayView} onClick={() => shift(1)}><IconChevronRight size={18} /></ActionIcon>
      {!isTodayView && <Button size={compact ? 'sm' : 'xs'} variant="light" onClick={() => setDay(today)}>Today</Button>}
    </Group>
  );
}

/** PC: all branches in one dense table — easier to compare side by side than cards. */
function BranchTable({ rows, userById, hideBalance, onOpen }) {
  return (
    <DataTable
      rows={rows}
      pageSize={50}
      minWidth={760}
      onRowClick={(r) => onOpen(r.id)}
      empty={<Empty icon={IconCashRegister} title="No branches here" description="Try another filter." />}
      columns={[
        {
          key: 'branch',
          header: 'Branch',
          mobile: 'title',
          sort: (r) => r.branch.name,
          render: (r) => (
            <div>
              <Text size="sm" fw={600}>{r.branch.name}</Text>
              <Text size="xs" c="dimmed">
                {r.register ? `${fmtTime(r.register.openedAt)} · ${userById[r.register.openedBy]?.name ?? '—'}${r.register.closedAt ? ` → ${fmtTime(r.register.closedAt)}` : ''}` : 'Not opened'}
              </Text>
            </div>
          ),
        },
        { key: 'status', header: 'Status', mobile: 'badge', sort: (r) => stateOf(r), render: (r) => <Badge size="sm" variant="light" color={STATE[stateOf(r)].color}>{STATE[stateOf(r)].label}</Badge> },
        { key: 'opening', header: 'Opening', align: 'right', sort: (r) => r.opening, render: (r) => (r.register ? <Text size="sm" className="num">{inr(r.opening)}</Text> : <Text size="sm" c="dimmed">—</Text>) },
        { key: 'in', header: 'Cash in', align: 'right', sort: (r) => r.cashIn, render: (r) => (r.register ? <Text size="sm" c="green.7" className="num">+{inr(r.cashIn)}</Text> : <Text size="sm" c="dimmed">—</Text>) },
        { key: 'out', header: 'Cash out', align: 'right', sort: (r) => r.cashOut, render: (r) => (r.register ? <Text size="sm" c="red.7" className="num">−{inr(r.cashOut)}</Text> : <Text size="sm" c="dimmed">—</Text>) },
        {
          key: 'drawer',
          header: 'In drawer',
          align: 'right',
          hidden: hideBalance,
          sort: (r) => r.balance,
          render: (r) => (r.register ? (
            <div>
              <Text size="sm" fw={700} className="num">{inr(r.register.closedAt && r.actual != null ? r.actual : r.balance)}</Text>
              <Text size="xs" c="dimmed">{r.register.closedAt ? 'counted' : 'expected'}</Text>
            </div>
          ) : <Text size="sm" c="dimmed">—</Text>),
        },
        { key: 'variance', header: 'Variance', align: 'right', hidden: hideBalance, sort: (r) => r.variance ?? 0, render: (r) => <Variance value={r.variance} /> },
      ]}
    />
  );
}

/** Month calendar: one tile per day, coloured by how that day's registers ended. */
function MonthCalendar({ day, monthDays, onPick }) {
  const first = dayjs(day).startOf('month');
  const lead = (first.day() + 6) % 7; // Monday first
  const cells = [...Array(lead).fill(null), ...Array.from({ length: first.daysInMonth() }, (_, i) => first.add(i, 'day').format('YYYY-MM-DD'))];
  const today = todayKey();
  return (
    <>
      <div className="cr-cal">
        {WEEK.map((w) => <Text key={w} size="10px" c="dimmed" ta="center" fw={600} tt="uppercase">{w}</Text>)}
        {cells.map((k, i) => {
          if (!k) return <span key={`x${i}`} />;
          const m = monthDays[k];
          const state = k > today ? 'future' : !m ? 'empty' : m.short ? 'short' : m.open ? 'open' : m.missing ? 'partial' : 'ok';
          const tip = !m ? (k > today ? '' : 'No registers') : `${m.registers} register(s) · out ${inr(m.cashOut)}${m.short ? ` · ${m.short} short` : ''}${m.open ? ` · ${m.open} still open` : ''}`;
          return (
            <Tooltip key={k} label={tip} disabled={!tip}>
              <UnstyledButton className="cr-cal-day" data-state={state} data-active={k === day || undefined} disabled={k > today} onClick={() => onPick(k)}>
                {dayjs(k).date()}
              </UnstyledButton>
            </Tooltip>
          );
        })}
      </div>
      <Group gap="md" mt="sm" justify="center">
        {[['ok', 'All matched'], ['short', 'Cash short'], ['open', 'Still open'], ['partial', 'Some not opened']].map(([s, l]) => (
          <Group key={s} gap={4}><span className="cr-dot" data-state={s} /><Text size="xs" c="dimmed">{l}</Text></Group>
        ))}
      </Group>
    </>
  );
}

export default function CashRegister() {
  const { branchId: scopeBranch, setScope, gstOnly } = useAuth();
  const d = useData('branches', 'registers', 'cash', 'users', 'transactions');
  const navigate = useNavigate();
  const pc = useMediaQuery('(min-width: 62em)');
  const [view, setView] = useState(null); // null = table on PC, cards on phones
  const layout = view ?? (pc ? 'table' : 'cards');
  const [day, setDay] = useState(todayKey());
  const [filter, setFilter] = useState('all');
  const [openId, setOpenId] = useState(null);
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const hiddenBills = useMemo(() => hiddenBillNos(d.transactions, gstOnly), [gstOnly, d.transactions]);
  const today = todayKey();

  const s = useMemo(() => {
    const branches = d.branches.filter((b) => (scopeBranch ? b.id === scopeBranch : b.active));
    const rows = branches.map((b) => {
      const sum = viewSummary(d.registers, d.cash, b.id, day, hiddenBills);
      const counted = sum.register?.closingCounted;
      return { id: b.id, branch: b, ...sum, actual: counted ?? null, variance: sum.register?.closedAt && counted != null ? r2(counted - sum.balance) : null };
    });
    const opened = rows.filter((r) => r.register);
    const add = (f) => opened.reduce((x, r) => x + f(r), 0);
    const closedRows = rows.filter((r) => r.variance != null);

    const month = dayjs(day).format('YYYY-MM');
    const monthDays = {};
    for (const reg of d.registers) {
      if (!reg.date.startsWith(month) || reg.date > today || !branches.some((b) => b.id === reg.branchId)) continue;
      const sum = viewSummary(d.registers, d.cash, reg.branchId, reg.date, hiddenBills);
      const m = (monthDays[reg.date] ??= { registers: 0, open: 0, short: 0, cashIn: 0, cashOut: 0 });
      m.registers += 1;
      m.cashIn += sum.cashIn;
      m.cashOut += sum.cashOut;
      if (!reg.closedAt) m.open += 1;
      else if (sum.register.closingCounted != null && sum.register.closingCounted - sum.balance < -0.009) m.short += 1;
    }
    Object.values(monthDays).forEach((m) => (m.missing = m.registers < branches.length));
    const mv = Object.values(monthDays);

    return {
      rows,
      opening: add((r) => r.opening),
      cashIn: add((r) => r.cashIn),
      cashOut: add((r) => r.cashOut),
      expected: add((r) => r.balance),
      counted: closedRows.reduce((x, r) => x + (r.actual ?? 0), 0),
      variance: r2(closedRows.reduce((x, r) => x + r.variance, 0)),
      closedCount: closedRows.length,
      counts: Object.fromEntries(['open', 'closed', 'short', 'none'].map((k) => [k, rows.filter((r) => (k === 'closed' ? ['closed', 'excess'].includes(stateOf(r)) : stateOf(r) === k)).length])),
      monthDays,
      month: { cashIn: mv.reduce((x, m) => x + m.cashIn, 0), cashOut: mv.reduce((x, m) => x + m.cashOut, 0), shortDays: mv.filter((m) => m.short).length, days: mv.length },
    };
  }, [d.branches, d.registers, d.cash, day, scopeBranch, hiddenBills, today]);

  const rows = s.rows.filter((r) => filter === 'all' || (filter === 'closed' ? ['closed', 'excess'].includes(stateOf(r)) : stateOf(r) === filter));
  const openRow = s.rows.find((r) => r.id === openId) ?? null;
  const shift = (n, unit = 'day') => {
    const next = dayjs(day).add(n, unit);
    setDay((next.isAfter(dayjs(), 'day') ? dayjs() : next).format('YYYY-MM-DD'));
  };
  const goToFunds = (id) => {
    setScope(id);
    navigate('/funds');
  };
  const isTodayView = day === today;

  return (
    <>
      <PageHeader
        title="Cash register"
        subtitle={`${scopeBranch ? s.rows[0]?.branch.name ?? '' : 'All branches'} · ${isTodayView ? 'today' : dayjs(day).format('dddd')}. Registers are opened and closed by branches in Funds.`}
        actions={pc ? <DayNav day={day} today={today} setDay={setDay} shift={shift} compact /> : null}
      />

      <Stack gap="lg">
        {!pc && (
          <Paper withBorder radius="md" p="xs">
            <DayNav day={day} today={today} setDay={setDay} shift={shift} />
          </Paper>
        )}

        {/* Day cash flow */}
        <Paper withBorder radius="md" p="md" className="cr-hero">
          <div className="cr-flow">
            <FlowStep label="Opening" value={inr(s.opening)} />
            <IconPlus size={16} className="cr-flow-op" />
            <FlowStep icon={IconPlus} label="Cash in" value={inr(s.cashIn)} color="green" />
            <IconMinus size={16} className="cr-flow-op" />
            <FlowStep icon={IconMinus} label="Cash out" value={inr(s.cashOut)} color="red" />
            {<IconEqual size={16} className="cr-flow-op" />}
            {<FlowStep label={isTodayView ? 'In drawers now' : 'Expected closing'} value={inr(s.expected)} strong />}
          </div>
          <Divider my="sm" />
          <Group justify="space-between" gap="xs">
            <Group gap={6}>
              <Badge variant="dot" color="green">{s.counts.open} open</Badge>
              <Badge variant="dot" color="gray">{s.counts.closed} closed</Badge>
              {s.counts.short > 0 && <Badge variant="dot" color="red">{s.counts.short} short</Badge>}
              {s.counts.none > 0 && <Badge variant="dot" color="orange">{s.counts.none} not opened</Badge>}
            </Group>
            {s.closedCount > 0 && (
              <Group gap={6}>
                <Text size="sm" c="dimmed">Counted {inr(s.counted)} ·</Text>
                <Variance value={s.variance} />
              </Group>
            )}
          </Group>
        </Paper>

        {s.counts.short > 0 && (
          <Alert color="red" icon={<IconAlertTriangle size={18} />} title="Cash short at closing">
            {s.rows.filter((r) => stateOf(r) === 'short').map((r) => r.branch.name).join(', ')}. Open the branch to check its entries, then talk to the manager.
          </Alert>
        )}

        <Grid gutter="lg" align="flex-start">
          <Grid.Col span={{ base: 12, lg: 8 }}>
            <Group justify="space-between" mb="sm" gap="xs" wrap="nowrap">
              <ScrollArea type="never">
                <SegmentedControl
                  size="xs"
                  value={filter}
                  onChange={setFilter}
                  data={[
                    { value: 'all', label: `All ${s.rows.length}` },
                    { value: 'open', label: `Open ${s.counts.open}` },
                    { value: 'closed', label: `Closed ${s.counts.closed}` },
                    { value: 'short', label: `Short ${s.counts.short}` },
                    { value: 'none', label: `Not opened ${s.counts.none}` },
                  ]}
                />
              </ScrollArea>
              {pc && (
                <SegmentedControl
                  size="xs"
                  value={layout}
                  onChange={setView}
                  data={[
                    { value: 'table', label: <Tooltip label="Table"><IconList size={16} style={{ display: 'block' }} /></Tooltip> },
                    { value: 'cards', label: <Tooltip label="Cards"><IconLayoutGrid size={16} style={{ display: 'block' }} /></Tooltip> },
                  ]}
                />
              )}
            </Group>
            {layout === 'table' ? (
              <Paper withBorder radius="md" style={{ overflow: 'hidden' }}>
                <BranchTable rows={rows} userById={userById} onOpen={setOpenId} />
              </Paper>
            ) : rows.length === 0 ? (
              <Paper withBorder radius="md"><Empty icon={IconCashRegister} title="No branches here" description="Try another filter." /></Paper>
            ) : (
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                {rows.map((r) => <BranchCard key={r.id} r={r} userById={userById} onOpen={() => setOpenId(r.id)} />)}
              </SimpleGrid>
            )}
          </Grid.Col>

          <Grid.Col span={{ base: 12, lg: 4 }} className="cr-side">
            {/* Month */}
            <SectionCard
              title={dayjs(day).format('MMMM YYYY')}
              icon={IconCalendarMonth}
              actions={
                <Group gap={4}>
                  <ActionIcon variant="subtle" aria-label="Previous month" onClick={() => setDay(dayjs(day).subtract(1, 'month').endOf('month').format('YYYY-MM-DD'))}><IconChevronLeft size={16} /></ActionIcon>
                  <ActionIcon variant="subtle" aria-label="Next month" disabled={dayjs(day).isSame(dayjs(), 'month')} onClick={() => shift(1, 'month')}><IconChevronRight size={16} /></ActionIcon>
                </Group>
              }
            >
              <SimpleGrid cols={{ base: 1, md: 2, lg: 1 }} spacing="lg">
                <MonthCalendar day={day} monthDays={s.monthDays} onPick={setDay} />
                <Stack gap="xs">
                  {[
                    ['Days with registers', s.month.days],
                    ['Cash in this month', inr(s.month.cashIn), 'green.7'],
                    ['Cash out this month', inr(s.month.cashOut), 'red.7'],
                    ['Days with cash short', s.month.shortDays, s.month.shortDays ? 'red.7' : undefined],
                  ].map(([k, v, c]) => (
                    <Group key={k} justify="space-between" className="cr-month-row">
                      <Text size="sm" c="dimmed">{k}</Text>
                      <Text fw={700} c={c} className="num">{v}</Text>
                    </Group>
                  ))}
                  <Group gap={6} mt="xs"><IconUser size={14} color="var(--mantine-color-dimmed)" /><Text size="xs" c="dimmed">Tap a day to see that day's registers.</Text></Group>
                </Stack>
              </SimpleGrid>
            </SectionCard>
          </Grid.Col>
        </Grid>
      </Stack>

      <BranchDayDrawer key={`${openId}${day}`} row={openRow} day={day} userById={userById} onClose={() => setOpenId(null)} onManage={goToFunds} />
    </>
  );
}
