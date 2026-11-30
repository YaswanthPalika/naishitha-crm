import { useState } from 'react';
import { Alert, Button, Grid, Group, NumberInput, Stack, Text } from '@mantine/core';
import { LineChart } from '@mantine/charts';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconChartLine, IconCoins, IconDatabase, IconRefresh } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { resetDemoData, setTodaysRates } from '../../data/services';
import { fmtDate, fmtDateTime, inr, todayKey } from '../../lib/format';
import { DataTable } from '../../components/DataTable';
import { PageHeader, SectionCard } from '../../components/ui';

export default function Settings() {
  const { user, logout } = useAuth();
  const d = useData('rates', 'users');
  const save = useAction(setTodaysRates, { success: "Today's rates saved" });
  const reset = useAction(resetDemoData, { success: 'Demo data has been reset' });

  const sorted = [...d.rates].sort((a, b) => b.date.localeCompare(a.date));
  const today = sorted.find((r) => r.date === todayKey());
  const latest = sorted[0];
  const [v, setV] = useState(null);
  const values = v ?? { cash: today?.cash ?? latest?.cash ?? '', imps: today?.imps ?? latest?.imps ?? '', silver: today?.silver ?? latest?.silver ?? '' };
  const userById = Object.fromEntries(d.users.map((u) => [u.id, u]));
  const chart = [...sorted].slice(0, 30).reverse().map((r) => ({ day: dayjs(r.date).format('DD MMM'), Cash: r.cash, IMPS: r.imps }));

  return (
    <>
      <PageHeader title="Rates & settings" subtitle="Set the daily gold rate used for all estimates and bills." />
      <Stack gap="lg">
        {!today && (
          <Alert color="red" icon={<IconAlertTriangle size={18} />}>
            Today's rate has not been set. Branches cannot create estimates until it is.
          </Alert>
        )}

        <Grid gutter="lg">
          <Grid.Col span={{ base: 12, md: 5 }}>
            <SectionCard title={`Today's rate · ${fmtDate(todayKey())}`} icon={IconCoins} h="100%">
              <Stack>
                <NumberInput label="Gold 24K — cash basis (₹/g)" prefix="₹ " min={0} decimalScale={2} value={values.cash} onChange={(x) => setV({ ...values, cash: x })} />
                <NumberInput label="Gold 24K — IMPS / bank basis (₹/g)" prefix="₹ " min={0} decimalScale={2} value={values.imps} onChange={(x) => setV({ ...values, imps: x })} />
                <NumberInput label="Silver (₹/g)" prefix="₹ " min={0} decimalScale={2} value={values.silver} onChange={(x) => setV({ ...values, silver: x })} />
                {today && (
                  <Text size="xs" c="dimmed">
                    Last set {fmtDateTime(today.createdAt)} by {userById[today.setBy]?.name ?? '—'}. Saving again updates today's rate.
                  </Text>
                )}
                <Group justify="flex-end">
                  <Button
                    loading={save.loading}
                    onClick={async () => {
                      if (await save.run({ cash: Number(values.cash), imps: Number(values.imps), silver: Number(values.silver) }, user)) setV(null);
                    }}
                  >
                    {today ? 'Update rate' : 'Set rate'}
                  </Button>
                </Group>
              </Stack>
            </SectionCard>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 7 }}>
            <SectionCard title="Rate trend — last 30 days" icon={IconChartLine} h="100%">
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
          </Grid.Col>
        </Grid>

        <SectionCard title="Rate history" icon={IconCoins} padding={0}>
          <DataTable
            rows={sorted}
            pageSize={10}
            minWidth={560}
            columns={[
              { key: 'date', header: 'Date', render: (r) => fmtDate(r.date) },
              { key: 'cash', header: 'Cash (₹/g)', align: 'right', render: (r) => <span className="num">{inr(r.cash)}</span> },
              { key: 'imps', header: 'IMPS (₹/g)', align: 'right', render: (r) => <span className="num">{inr(r.imps)}</span> },
              { key: 'silver', header: 'Silver (₹/g)', align: 'right', render: (r) => <span className="num">{inr(r.silver)}</span> },
              { key: 'by', header: 'Set by', render: (r) => userById[r.setBy]?.name ?? '—' },
            ]}
          />
        </SectionCard>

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
      </Stack>
    </>
  );
}
