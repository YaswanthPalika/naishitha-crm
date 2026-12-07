import { useState } from 'react';
import { Alert, Badge, Button, Grid, Group, NumberInput, Paper, SimpleGrid, Stack, Text } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { LineChart } from '@mantine/charts';
import { modals } from '@mantine/modals';
import {
  IconAlertTriangle, IconCalendar, IconCalendarPlus, IconChartLine, IconCoins, IconDatabase, IconHistory, IconLock, IconPencil, IconRefresh,
} from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { resetDemoData, setRateForDate, setTodaysRates } from '../../data/services';
import { rateLockedIn } from '../../data/selectors';
import { REMOTE } from '../../data/remote';
import { fmtDate, fmtDateTime, inr, todayKey } from '../../lib/format';
import { DataTable } from '../../components/DataTable';
import { karatRate, rateShare } from '../../lib/rates';
import { FormModal, PageHeader, SectionCard } from '../../components/ui';

/** Karat rates are worked out from the 24K rate by purity. */
const KARAT_GRID = [
  { label: '24K', pct: 99.9 },
  { label: '22K', pct: 91.67 },
  { label: '20K', pct: 83.33 },
  { label: '18K', pct: 75 },
  { label: '16K', pct: 66.67 },
  { label: '14K', pct: 58.33 },
];
const karat = karatRate;
const num = (v) => (v === '' || v == null ? null : Number(v));

function KaratGrid({ title, rate }) {
  return (
    <div>
      <Group gap={6} mb={6}>
        <Text size="sm" fw={700} c="gold.4">{title}</Text>
        <Text size="xs" c="gray.5" className="num">{rate > 0 ? `${inr(rate)}/g (24K)` : 'not set'}</Text>
      </Group>
      <SimpleGrid cols={{ base: 3, sm: 6 }} spacing={6}>
        {KARAT_GRID.map((k) => (
          <Paper key={k.label} p={8} radius="sm" bg="rgba(255,255,255,0.08)" ta="center">
            <Text size="xs" fw={700} c="gold.3">{k.label}</Text>
            <Text size="xs" c="gray.4">{rateShare(k.pct)}%</Text>
            <Text size="sm" fw={700} c="white" className="num" style={{ whiteSpace: 'normal' }}>{inr(karat(rate, k.pct))}</Text>
          </Paper>
        ))}
      </SimpleGrid>
    </div>
  );
}

/** Set or correct the rate for any day up to today. */
function RateModal({ initial, rates, onClose }) {
  const { user } = useAuth();
  const save = useAction(setRateForDate, { success: (r) => `Rate for ${fmtDate(r.date)} saved` });
  const [v, setV] = useState(() => ({
    date: initial?.date ?? todayKey(),
    cash: initial?.cash ?? '',
    imps: initial?.imps ?? '',
    silver: initial?.silver ?? '',
    reason: '',
  }));
  const existing = rates.find((r) => r.date === v.date);
  const pick = (date) => {
    const row = rates.find((r) => r.date === date);
    setV({ date, cash: row?.cash ?? v.cash, imps: row?.imps ?? v.imps, silver: row?.silver ?? v.silver, reason: '' });
  };
  const submit = async () => {
    const ok = await save.run({ date: v.date, cash: num(v.cash), imps: num(v.imps) ?? num(v.cash), silver: num(v.silver) }, user);
    if (ok) onClose();
  };

  return (
    <FormModal onClose={onClose} title="Set / edit rate for a date" size="md">
      <Stack>
        <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={16} />} p="xs">
          <Text size="xs">
            Use this to backfill a missing past rate or correct a wrong one. Bills already made on that day are <b>not</b> recalculated. Every change is
            recorded in the audit log.
          </Text>
        </Alert>
        <DatePickerInput
          label="Date"
          withAsterisk
          leftSection={<IconCalendar size={16} />}
          valueFormat="DD MMM YYYY"
          maxDate={todayKey()}
          value={v.date}
          onChange={(d) => d && pick(dayjs(d).format('YYYY-MM-DD'))}
          description="Cannot be a future date"
        />
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
          <NumberInput label="24K cash (₹/g)" withAsterisk prefix="₹ " min={0} decimalScale={2} value={v.cash} onChange={(x) => setV({ ...v, cash: x })} data-autofocus />
          <NumberInput label="24K IMPS (₹/g)" placeholder="Same as cash" prefix="₹ " min={0} decimalScale={2} value={v.imps} onChange={(x) => setV({ ...v, imps: x })} />
          <NumberInput label="Silver (₹/g)" withAsterisk prefix="₹ " min={0} decimalScale={2} value={v.silver} onChange={(x) => setV({ ...v, silver: x })} />
        </SimpleGrid>
        {existing && <Text size="xs" c="dimmed">A rate of {inr(existing.cash)}/g is already set for this day. Saving replaces it.</Text>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button
            loading={save.loading}
            disabled={!(Number(v.cash) > 0) || !(Number(v.silver) > 0)}
            onClick={submit}
          >
            Save rate
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Settings() {
  const { user, logout } = useAuth();
  const d = useData('rates', 'users', 'transactions', 'estimates', 'sales');
  const save = useAction(setTodaysRates, { success: "Today's rates saved" });
  const reset = useAction(resetDemoData, { success: 'Demo data has been reset' });

  const sorted = [...d.rates].sort((a, b) => b.date.localeCompare(a.date));
  const today = sorted.find((r) => r.date === todayKey());
  const latest = sorted[0];
  const [v, setV] = useState(null);
  const [modal, setModal] = useState(null); // { initial? }
  const values = v ?? { cash: today?.cash ?? latest?.cash ?? '', imps: today?.imps ?? latest?.imps ?? '', silver: today?.silver ?? latest?.silver ?? '', reason: '' };
  const userById = Object.fromEntries(d.users.map((u) => [u.id, u]));
  const chart = [...sorted].slice(0, 30).reverse().map((r) => ({ day: dayjs(r.date).format('DD MMM'), Cash: r.cash, IMPS: r.imps }));

  // Once the day's first bill, estimate or sale is made the rate shows as locked (earlier bills keep their rate).
  const locked = !d.loading && rateLockedIn(d, todayKey());
  const cashNow = num(values.cash);
  const impsNow = num(values.imps) ?? cashNow;
  const shown = { cash: cashNow ?? 0, imps: impsNow ?? 0, silver: num(values.silver) ?? 0 };

  const trend = chart.length > 1 ? chart[chart.length - 1].Cash - chart[0].Cash : 0;
  const trendPct = chart.length > 1 && chart[0].Cash ? (trend / chart[0].Cash) * 100 : 0;

  return (
    <>
      <PageHeader
        title="Gold rate"
        subtitle="Set the daily 24K buying rate used for every estimate and bill."
        actions={
          <Button variant="default" leftSection={<IconCalendarPlus size={16} />} onClick={() => setModal({})}>
            Set rate for a date
          </Button>
        }
      />
      <Stack gap="lg">
        {!today && (
          <Alert color="red" icon={<IconAlertTriangle size={18} />}>
            Today's rate has not been set. Branches cannot create estimates until it is.
          </Alert>
        )}

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, md: 5 }}>
            <SectionCard title={`Today's 24K buying rate · ${fmtDate(todayKey())}`} icon={IconCoins} h="100%">
              <Stack>
                {locked && (
                  <Alert color="yellow" variant="light" icon={<IconLock size={16} />} p="xs">
                    <Text size="xs">
                      Today's first transaction has been made. A new rate applies to bills from now on; earlier bills keep their rate.
                    </Text>
                  </Alert>
                )}
                <NumberInput label="24K cash rate (₹/g)" withAsterisk prefix="₹ " min={0} decimalScale={2} size="md" value={values.cash} onChange={(x) => setV({ ...values, cash: x })} />
                <SimpleGrid cols={2} spacing="sm">
                  <NumberInput label="IMPS (₹/g)" placeholder="Same as cash" prefix="₹ " min={0} decimalScale={2} value={values.imps} onChange={(x) => setV({ ...values, imps: x })} />
                  <NumberInput label="Silver (₹/g)" withAsterisk prefix="₹ " min={0} decimalScale={2} value={values.silver} onChange={(x) => setV({ ...values, silver: x })} />
                </SimpleGrid>
                <Text size="xs" c="dimmed">Leave IMPS blank to use the cash rate. Silver is separate.</Text>
                {today && (
                  <Text size="xs" c="dimmed">
                    Last set {fmtDateTime(today.updatedAt ?? today.createdAt)} by {userById[today.updatedBy ?? today.setBy]?.name ?? '—'}.
                  </Text>
                )}
                <Button
                  fullWidth
                  loading={save.loading}
                  disabled={!(Number(values.cash) > 0) || !(Number(values.silver) > 0)}
                  onClick={async () => {
                    if (await save.run({ cash: cashNow, imps: impsNow, silver: num(values.silver) }, user)) setV(null);
                  }}
                >
                  {today ? 'Update rate' : 'Set rate'}
                </Button>
              </Stack>
            </SectionCard>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Paper p="lg" radius="md" h="100%" style={{ background: 'linear-gradient(135deg, #2b1d10 0%, #5a1f24 100%)' }}>
              <Stack gap="md">
                <Group justify="space-between" wrap="wrap" gap="xs">
                  <Text fw={700} c="gold.3">Auto-calculated karat rates</Text>
                  {locked ? <Badge color="yellow" leftSection={<IconLock size={12} />}>Locked</Badge> : <Badge color="green">Active</Badge>}
                </Group>
                <KaratGrid title="Cash" rate={shown.cash} />
                <KaratGrid title="IMPS" rate={shown.imps} />
                <Text size="sm" c="gray.3" className="num">
                  Silver — <b>{inr(shown.silver)}/g</b>
                  {today && <Text span size="xs" c="gray.5"> · set {fmtDateTime(today.updatedAt ?? today.createdAt)}</Text>}
                </Text>
              </Stack>
            </Paper>
          </Grid.Col>
        </Grid>

        <SectionCard
          title="30-day rate trend (24K ₹/g)"
          icon={IconChartLine}
          actions={
            chart.length > 1 && (
              <Badge color={trend < 0 ? 'red' : 'green'} variant="filled" className="num">
                {trend < 0 ? '▼' : '▲'} {inr(Math.abs(trend))} ({Math.abs(trendPct).toFixed(2)}%)
              </Badge>
            )
          }
        >
          <LineChart
            h={260}
            data={chart}
            dataKey="day"
            series={[
              { name: 'Cash', color: 'gold.6' },
              { name: 'IMPS', color: 'blue.6' },
            ]}
            valueFormatter={(n) => inr(n)}
            curveType="monotone"
            withDots={false}
            yAxisProps={{ domain: ['dataMin - 50', 'dataMax + 50'], width: 90 }}
            gridAxis="y"
          />
        </SectionCard>

        <SectionCard title="Rate history" icon={IconHistory} padding={0}>
          <DataTable
            rows={sorted}
            pageSize={10}
            minWidth={980}
            columns={[
              { key: 'date', header: 'Date', mobile: 'title', render: (r) => <Text size="sm" fw={600}>{fmtDate(r.date)}{r.date === todayKey() && <Badge size="xs" ml={6}>Today</Badge>}</Text> },
              { key: 'cash', header: '24K cash', align: 'right', render: (r) => <Text size="sm" fw={600} className="num">{inr(r.cash)}</Text> },
              { key: 'k22', header: '22K', align: 'right', render: (r) => <span className="num">{inr(karat(r.cash, 91.67))}</span> },
              { key: 'k18', header: '18K', align: 'right', render: (r) => <span className="num">{inr(karat(r.cash, 75))}</span> },
              { key: 'imps', header: '24K IMPS', align: 'right', render: (r) => <span className="num">{inr(r.imps)}</span> },
              { key: 'silver', header: 'Silver', align: 'right', render: (r) => <span className="num">{inr(r.silver)}</span> },
              {
                key: 'status',
                header: 'Status',
                mobile: 'badge',
                render: (r) => (rateLockedIn(d, r.date) ? <Badge color="yellow" leftSection={<IconLock size={11} />}>Locked</Badge> : <Badge color="green">Active</Badge>),
              },
              {
                key: 'by',
                header: 'Set by',
                render: (r) => (
                  <>
                    <Text size="sm">{userById[r.setBy]?.name ?? '—'}</Text>
                    <Text size="xs" c="dimmed">{fmtDateTime(r.createdAt)}</Text>
                  </>
                ),
              },
              {
                key: 'reason',
                header: 'Last change',
                render: (r) =>
                  r.changeCount > 0 ? (
                    <>
                      <Text size="sm">
                        {userById[r.updatedBy]?.name ?? '—'} · {fmtDateTime(r.updatedAt)}
                        <Badge size="xs" color="gray" ml={6}>{r.changeCount} change{r.changeCount === 1 ? '' : 's'}</Badge>
                      </Text>
                      <Text size="xs" c="dimmed">
                        {r.previous ? `was ${inr(r.previous.cash)}` : ''}
                      </Text>
                    </>
                  ) : (
                    <Text size="sm" c="dimmed">Not changed</Text>
                  ),
              },
              {
                key: 'edit',
                header: '',
                align: 'right',
                render: (r) => (
                  <Button size="xs" variant="light" leftSection={<IconPencil size={14} />} onClick={() => setModal({ initial: r })}>
                    Edit
                  </Button>
                ),
              },
            ]}
          />
        </SectionCard>

        {!REMOTE && (
        <SectionCard title="Demo data" icon={IconDatabase}>
          <Group justify="space-between" wrap="wrap">
            <Text size="sm" c="dimmed" maw={620}>
              All data is stored in this browser until the real backend is connected. Resetting restores the original sample branches, users and records and signs you out.
            </Text>
            <Button
              color="red"
              variant="light"
              leftSection={<IconRefresh size={16} />}
              loading={reset.loading}
              onClick={() =>
                modals.openConfirmModal({
                  title: 'Reset all demo data?',
                  children: <Text size="sm">Everything you have added or changed will be lost.</Text>,
                  labels: { confirm: 'Reset', cancel: 'Cancel' },
                  confirmProps: { color: 'red' },
                  onConfirm: async () => {
                    if (await reset.run(user)) logout();
                  },
                })
              }
            >
              Reset demo data
            </Button>
          </Group>
        </SectionCard>
        )}
      </Stack>

      {modal && <RateModal initial={modal.initial} rates={d.rates} onClose={() => setModal(null)} />}
    </>
  );
}
