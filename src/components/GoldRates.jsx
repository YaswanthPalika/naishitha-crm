import { Link } from 'react-router-dom';
import {
  ActionIcon, Anchor, Box, Button, Divider, Group, Loader, Paper, Popover, Skeleton, Stack, Table, Text, Tooltip, UnstyledButton,
} from '@mantine/core';
import { IconAlertTriangle, IconArrowDownRight, IconArrowUpRight, IconRefresh, IconSettings } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { useMarketRates } from '../data/market';
import { rateForDay } from '../data/selectors';
import { MARKET } from '../config';
import { fromNow, fmtDateTime, todayKey } from '../lib/format';

const rupees = (n, digits = 0) =>
  n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

function LiveDot({ error }) {
  return <span className={error ? 'live-dot live-dot--off' : 'live-dot'} aria-hidden />;
}

function Change({ change, size = 'xs' }) {
  if (!change || Math.abs(change.pct) < 0.005) return null;
  const up = change.abs > 0;
  const Icon = up ? IconArrowUpRight : IconArrowDownRight;
  return (
    <Text span size={size} c={up ? 'teal.7' : 'red.7'} fw={600} className="num" style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      <Icon size={12} stroke={2.4} />
      {Math.abs(change.pct).toFixed(2)}%
    </Text>
  );
}

function Details({ data, isFetching, refetch, error }) {
  const { can } = useAuth();
  const { rates } = useData('rates');
  const branchRate = rateForDay(rates, todayKey());

  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <div>
          <Group gap={6}>
            <LiveDot error={!!error} />
            <Text fw={700}>Live gold rate</Text>
          </Group>
          <Text size="xs" c="dimmed">
            {data ? `Updated ${fromNow(data.updatedAt)} · ${fmtDateTime(data.updatedAt)}` : 'Fetching…'}
          </Text>
        </div>
        <Tooltip label="Refresh now">
          <ActionIcon variant="default" onClick={() => refetch()} loading={isFetching} aria-label="Refresh rates">
            <IconRefresh size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>

      {error && (
        <Text size="xs" c="red">
          Could not reach the rate service{data ? ' — showing the last rate received.' : '.'}
        </Text>
      )}

      {data && (
        <>
          <Table withTableBorder withColumnBorders verticalSpacing={6} fz="sm" className="rates-table">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Gold</Table.Th>
                <Table.Th ta="right">Per gram</Table.Th>
                <Table.Th ta="right">Per 10 g</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {MARKET.karats.map((k) => (
                <Table.Tr key={k.key}>
                  <Table.Td>
                    <Text size="sm" fw={600}>{k.label}</Text>
                    <Text size="xs" c="dimmed">{k.purity}% pure</Text>
                  </Table.Td>
                  <Table.Td ta="right" fw={600} className="num">{rupees(data[k.key])}</Table.Td>
                  <Table.Td ta="right" className="num">{rupees(data[k.key] * 10)}</Table.Td>
                </Table.Tr>
              ))}
              {data.silverPerGram && (
                <Table.Tr>
                  <Table.Td>
                    <Text size="sm" fw={600}>Silver</Text>
                    <Text size="xs" c="dimmed">per kg {rupees(data.silverPerGram * 1000)}</Text>
                  </Table.Td>
                  <Table.Td ta="right" fw={600} className="num">{rupees(data.silverPerGram, 2)}</Table.Td>
                  <Table.Td ta="right" className="num">{rupees(data.silverPerGram * 10)}</Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>

          {data.change && (
            <Text size="xs" c="dimmed">
              24K vs {fromNow(data.change.since)}: <Change change={data.change} /> ({data.change.abs > 0 ? '+' : '−'}
              {rupees(Math.abs(data.change.abs))}/g)
            </Text>
          )}

          <Paper withBorder p="xs" bg="var(--mantine-color-default-hover)">
            <Group justify="space-between" gap={4}>
              <Text size="xs" c="dimmed">International spot</Text>
              <Text size="xs" fw={600} className="num">
                ${data.spotUsdOz?.toLocaleString('en-US', { maximumFractionDigits: 2 })}/oz · ₹{data.usdInr?.toFixed(2)}/$
              </Text>
            </Group>
            <Group justify="space-between" gap={4} mt={2}>
              <Text size="xs" c="dimmed">24K spot (no duty)</Text>
              <Text size="xs" fw={600} className="num">{rupees(data.spot24)}/g</Text>
            </Group>
          </Paper>
        </>
      )}

      <Divider />
      <div>
        <Text size="xs" fw={600} tt="uppercase" c="dimmed" mb={4}>Our buying rate today</Text>
        {branchRate?.date === todayKey() ? (
          <Group gap="lg">
            <Text size="sm">Cash <b className="num">{rupees(branchRate.cash)}</b>/g</Text>
            <Text size="sm">IMPS <b className="num">{rupees(branchRate.imps)}</b>/g</Text>
          </Group>
        ) : (
          <Text size="sm" c="orange">Not set yet for today.</Text>
        )}
        {can('rates.manage') && (
          <Button component={Link} to="/settings" size="xs" variant="light" mt="xs" leftSection={<IconSettings size={14} />}>
            Set today's buying rate
          </Button>
        )}
      </div>

      <Text size="xs" c="dimmed" lh={1.4}>
        Indian market estimate = international spot × USD/INR + {MARKET.importDutyPct}% import duty. Excludes 3% GST and local premiums. Source:{' '}
        <Anchor href={MARKET.sourceUrl} target="_blank" rel="noreferrer" size="xs">{MARKET.sourceName}</Anchor>. Refreshes every {MARKET.refreshMinutes} minutes.
      </Text>
    </Stack>
  );
}

/** Header widget: live 24K / 22K / 18K rates per gram. */
export function GoldRates() {
  const { data, error, isPending, isFetching, refetch } = useMarketRates();

  const columns = (
    <Group gap={0} wrap="nowrap" className="rates-strip">
      {MARKET.karats.map((k, i) => (
        <Box key={k.key} className="rates-cell" data-first={i === 0 || undefined}>
          <Text className="rates-karat">{k.label}</Text>
          {isPending ? (
            <Skeleton h={14} w={60} mt={3} />
          ) : (
            <Text className="rates-value num">{data ? rupees(data[k.key]) : '—'}</Text>
          )}
        </Box>
      ))}
    </Group>
  );

  return (
    <Popover width={360} position="bottom" shadow="lg" withArrow>
      <Popover.Target>
        <UnstyledButton className="rates-card" aria-label="Today's gold rates">
          <Box visibleFrom="lg">
            <Group gap={10} wrap="nowrap" pl={10} pr={4}>
              <Stack gap={0} align="flex-start" style={{ lineHeight: 1 }}>
                <Group gap={5} wrap="nowrap">
                  {isFetching && !isPending ? <Loader size={8} color="gold" /> : <LiveDot error={!!error && !data} />}
                  <Text size="10px" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: 0.6 }}>Gold /g</Text>
                </Group>
                <Box mt={3}>{data?.change ? <Change change={data.change} size="10px" /> : <Text size="10px" c="dimmed">Live</Text>}</Box>
              </Stack>
              {columns}
            </Group>
          </Box>
          {/* Compact version for smaller screens */}
          <Group gap={6} wrap="nowrap" px={10} hiddenFrom="lg">
            {error && !data ? <IconAlertTriangle size={14} color="var(--mantine-color-orange-6)" /> : <LiveDot />}
            <Text size="xs" fw={700} c="dimmed">24K</Text>
            <Text size="sm" fw={700} className="num">{data ? rupees(data.k24) : '—'}</Text>
          </Group>
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Details data={data} error={error} isFetching={isFetching} refetch={refetch} />
      </Popover.Dropdown>
    </Popover>
  );
}
