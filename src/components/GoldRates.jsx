import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Popover, Skeleton, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { IconAlertTriangle, IconArrowDownRight, IconArrowUpRight, IconCoins, IconSettings } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData, useTodayRate } from '../data/hooks';
import { RATE_KARATS, karatRate, rateShare } from '../lib/rates';
import { fmtDate, fmtDateTime } from '../lib/format';

/** The three rates shown on the header chip. */
const CHIP_KARATS = RATE_KARATS.filter((k) => ['24', '22', '18'].includes(k.value));

const rupees = (n, digits = 0) =>
  n == null ? '—' : `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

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

function Details({ rate, isToday, change }) {
  const { can } = useAuth();
  const { users } = useData('users');
  const by = (id) => users.find((u) => u.id === id)?.name ?? '—';

  return (
    <Stack gap="sm">
      <div>
        <Text fw={700}>Today's gold rate</Text>
        {rate && (
          <Text size="xs" c="dimmed">
            Set by {by(rate.updatedBy ?? rate.setBy)} · {fmtDateTime(rate.updatedAt ?? rate.createdAt)}
          </Text>
        )}
      </div>

      {!rate ? (
        <Alert color="red" p="xs" icon={<IconAlertTriangle size={16} />}>No rate has been set yet.</Alert>
      ) : (
        <>
          {!isToday && (
            <Alert color="orange" p="xs" icon={<IconAlertTriangle size={16} />}>
              <Text size="xs">Today's rate is not set yet. Showing the rate from {fmtDate(rate.date)}.</Text>
            </Alert>
          )}
          <Table withTableBorder withColumnBorders verticalSpacing={6} fz="sm" className="rates-table">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Gold (₹/g)</Table.Th>
                <Table.Th ta="right">Cash</Table.Th>
                <Table.Th ta="right">IMPS</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {RATE_KARATS.map((k) => (
                <Table.Tr key={k.value}>
                  <Table.Td>
                    <Text size="sm" fw={600}>{k.label}</Text>
                    <Text size="xs" c="dimmed">{rateShare(k.purity) === 100 ? 'Rate you set' : `${rateShare(k.purity)}% of 24K`}</Text>
                  </Table.Td>
                  <Table.Td ta="right" fw={600} className="num">{rupees(karatRate(rate.cash, k.purity))}</Table.Td>
                  <Table.Td ta="right" className="num">{rupees(karatRate(rate.imps, k.purity))}</Table.Td>
                </Table.Tr>
              ))}
              {rate.silver > 0 && (
                <Table.Tr>
                  <Table.Td>
                    <Text size="sm" fw={600}>Silver</Text>
                    <Text size="xs" c="dimmed">per kg {rupees(rate.silver * 1000)}</Text>
                  </Table.Td>
                  <Table.Td ta="right" fw={600} className="num" colSpan={2}>{rupees(rate.silver, 2)}</Table.Td>
                </Table.Tr>
              )}
            </Table.Tbody>
          </Table>
          {change && (
            <Text size="xs" c="dimmed">
              24K cash vs {fmtDate(change.since)}: <Change change={change} /> ({change.abs > 0 ? '+' : '−'}{rupees(Math.abs(change.abs))}/g)
            </Text>
          )}
        </>
      )}

      <Text size="xs" c="dimmed" lh={1.4}>
        Set by head office on the Gold rate page. Every estimate, bill, pledge check and total in the app uses this rate.
      </Text>
      {can('rates.manage') && (
        <Button component={Link} to="/settings" size="xs" variant="light" leftSection={<IconSettings size={14} />}>
          {isToday ? 'Update rate' : "Set today's rate"}
        </Button>
      )}
    </Stack>
  );
}

/** Header chip with today's 24K / 22K / 18K rates (head office rate); `strip` is the phone version. Opens the full karat table. */
export function GoldRates({ strip = false }) {
  const { rate, isToday, change, loading } = useTodayRate();
  return (
    <Popover width={330} position="bottom" shadow="lg" withArrow>
      <Popover.Target>
        {strip ? (
          <UnstyledButton className="rates-strip-bar" aria-label="Today's gold rates">
            {CHIP_KARATS.map((k) => (
              <span key={k.value} className="num">
                <span className="k">{k.label}</span>
                <b>{loading ? '…' : rate ? rupees(karatRate(rate.cash, k.purity)) : '—'}</b>
              </span>
            ))}
            {!loading && rate && !isToday && <Badge size="xs" color="orange" variant="filled">Old</Badge>}
          </UnstyledButton>
        ) : (
        <UnstyledButton className="hdr-chip hdr-chip--gold" aria-label="Today's gold rates">
          <IconCoins size={18} stroke={1.7} className="hdr-chip-icon" />
          {CHIP_KARATS.map((k, i) => (
            <span key={k.value} className="hdr-chip-text hdr-rate" data-extra={i > 0 || undefined}>
              <span className="hdr-chip-label">
                {k.label}
                {i === 0 && !loading && rate && !isToday && <Badge size="xs" color="orange" variant="filled" ml={4}>Old</Badge>}
              </span>
              {loading ? <Skeleton h={14} w={56} mt={2} /> : (
                <span className="hdr-chip-value num">
                  {rate ? rupees(karatRate(rate.cash, k.purity)) : 'Not set'}
                </span>
              )}
            </span>
          ))}
        </UnstyledButton>
        )}
      </Popover.Target>
      <Popover.Dropdown>
        <Details rate={rate} isToday={isToday} change={change} />
      </Popover.Dropdown>
    </Popover>
  );
}
