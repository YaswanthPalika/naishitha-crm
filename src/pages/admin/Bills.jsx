import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { ActionIcon, Anchor, Badge, Button, Card, Collapse, Group, Select, SimpleGrid, Stack, Text, TextInput, Textarea, Tooltip } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import {
  IconAdjustmentsHorizontal, IconCalendar, IconCircleCheck, IconCoins, IconDownload, IconEye, IconFileDollar, IconPrinter, IconScale, IconSearch, IconX,
} from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { cancelTransaction, closeBill } from '../../data/services';
import { billsFor } from '../../data/selectors';
import { downloadCsv, fmtDateTime, grams, inr, todayKey } from '../../lib/format';
import { TXN_TYPES } from '../../config';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard } from '../../components/ui';

const STATUS = [
  { value: 'all', label: 'All bills' },
  { value: 'open', label: 'Open (not closed)' },
  { value: 'closed', label: 'Closed by accounts' },
  { value: 'cancelled', label: 'Cancelled' },
];

function statusOf(t) {
  if (t.status === 'cancelled') return 'cancelled';
  return t.closedAt ? 'closed' : 'open';
}

function CancelModal({ bill, onClose }) {
  const { user } = useAuth();
  const cancel = useAction(cancelTransaction, { success: `Bill ${bill.billNo} cancelled` });
  const [reason, setReason] = useState('');
  return (
    <FormModal title={`Cancel bill ${bill.billNo}?`} onClose={onClose} size="md">
      <Stack>
        <Text size="sm">
          The bill of <b>{inr(bill.amount)}</b> is marked cancelled.{bill.cashAmount > 0 ? ` ${inr(bill.cashAmount)} paid in cash is added back to the branch cash register (it must be open today).` : ''} This can't be undone.
        </Text>
        <Textarea label="Reason" withAsterisk autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Keep bill</Button>
          <Button
            color="red"
            loading={cancel.loading}
            disabled={!reason.trim()}
            onClick={async () => {
              if (await cancel.run(bill.id, reason, user)) onClose();
            }}
          >
            Cancel bill
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Bills() {
  const { user, branchId: scopeBranch, gstOnly } = useAuth();
  const d = useData('transactions', 'customers', 'branches');
  const close = useAction(closeBill, { success: (t) => `Bill ${t.billNo} closed` });
  const phone = useMediaQuery('(max-width: 48em)');
  const [filtersOpen, filters] = useDisclosure(false);

  const [branch, setBranch] = useState('all');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [range, setRange] = useState([null, null]);
  const [q, setQ] = useState('');
  const [cancelling, setCancelling] = useState(null);

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const branchFilter = scopeBranch ?? (branch === 'all' ? null : branch);

  const rows = useMemo(() => {
    const [from, to] = range;
    const term = q.trim().toLowerCase();
    return billsFor(d.transactions, gstOnly).filter((t) => {
      if (branchFilter && t.branchId !== branchFilter) return false;
      if (type !== 'all' && t.type !== type) return false;
      if (status !== 'all' && statusOf(t) !== status) return false;
      const day = dayjs(t.createdAt).format('YYYY-MM-DD');
      if (from && day < dayjs(from).format('YYYY-MM-DD')) return false;
      if (to && day > dayjs(to).format('YYYY-MM-DD')) return false;
      if (term) {
        const c = customerById[t.customerId];
        if (![t.billNo, c?.name, c?.mobile].some((v) => v?.toLowerCase().includes(term))) return false;
      }
      return true;
    });
  }, [d.transactions, gstOnly, branchFilter, type, status, range, q, customerById]);

  const live = rows.filter((t) => t.status === 'paid');
  const totalGold = live.reduce((s, t) => s + (t.netWeight || 0), 0);
  const totalPayout = live.reduce((s, t) => s + (t.amount || 0), 0);
  const activeFilters = [branch !== 'all' && !scopeBranch, type !== 'all', status !== 'all', range[0] || range[1]].filter(Boolean).length;

  const askClose = (t) =>
    modals.openConfirmModal({
      title: `Close bill ${t.billNo}?`,
      children: <Text size="sm">Mark this bill as checked and closed by accounts. Paid {inr(t.amount)} to {customerById[t.customerId]?.name ?? 'the customer'}.</Text>,
      labels: { confirm: 'Close bill', cancel: 'Not now' },
      onConfirm: () => close.run(t.id, user),
    });

  const exportCsv = () =>
    downloadCsv(`bills-${todayKey()}.csv`, [
      ['Bill no', 'Date', 'Customer', 'Mobile', 'Branch', 'Type', 'Net (g)', 'Amount', 'Cash', 'Account', 'Status'],
      ...rows.map((t) => [
        t.billNo, fmtDateTime(t.createdAt), customerById[t.customerId]?.name, customerById[t.customerId]?.mobile, branchById[t.branchId]?.name,
        TXN_TYPES[t.type], t.netWeight, t.amount, t.cashAmount, t.accountAmount, STATUS.find((x) => x.value === statusOf(t))?.label,
      ]),
    ]);

  const moreFilters = (
    <>
      {!scopeBranch && (
        <Select
          label="Branch"
          value={branch}
          onChange={setBranch}
          data={[{ value: 'all', label: 'All branches' }, ...d.branches.map((b) => ({ value: b.id, label: b.name }))]}
        />
      )}
      <Select label="Type" value={type} onChange={setType} data={[{ value: 'all', label: 'All types' }, ...Object.entries(TXN_TYPES).map(([value, label]) => ({ value, label }))]} />
      <DatePickerInput
        type="range"
        label="Date range"
        placeholder="Any date"
        leftSection={<IconCalendar size={16} />}
        value={range}
        onChange={setRange}
        maxDate={todayKey()}
        valueFormat="DD MMM YYYY"
        clearable
        allowSingleDateInRange
      />
      <Select label="Status" value={status} onChange={setStatus} data={STATUS} />
    </>
  );

  return (
    <>
      <PageHeader
        title="Bills"
        subtitle={gstOnly ? 'GST bills generated across branches.' : 'Every generated bill. Accounts close bills here once the payment is checked.'}
        actions={
          <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        }
      />

      <Stack gap="lg">
        <Card>
          {phone ? (
            <Stack gap="sm">
              <Group gap="xs" wrap="nowrap">
                <TextInput placeholder="Bill no, name or mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ flex: 1 }} />
                <Button variant={activeFilters ? 'light' : 'default'} leftSection={<IconAdjustmentsHorizontal size={16} />} onClick={filters.toggle}>
                  {activeFilters ? `Filters · ${activeFilters}` : 'Filters'}
                </Button>
              </Group>
              <Collapse expanded={filtersOpen}>
                <Stack gap="sm">{moreFilters}</Stack>
              </Collapse>
            </Stack>
          ) : (
            <SimpleGrid cols={{ base: 1, sm: 2, md: 5 }}>
              {moreFilters}
              <TextInput label="Search" placeholder="Bill no, name or mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
            </SimpleGrid>
          )}
        </Card>

        <Group gap="xs" wrap="wrap">
          <Text size="sm" c="dimmed">{rows.length} bill(s)</Text>
          <Badge size="lg" color="dark" variant="filled" leftSection={<IconScale size={14} />} className="num">{grams(totalGold)} total gold</Badge>
          <Badge size="lg" color="gold" variant="filled" leftSection={<IconCoins size={14} />} className="num">{inr(totalPayout)} total payout</Badge>
        </Group>

        <SectionCard title="Bills" icon={IconFileDollar} padding={0}>
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={1150}
            pageSize={20}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={<Empty icon={IconFileDollar} title="No bills for this filter" description="Try clearing the filters." />}
            columns={[
              { key: 'bill', header: 'Bill #', mobile: 'title', sort: (t) => t.billNo, render: (t) => <Text className="mono" fw={600}>{t.billNo}</Text> },
              {
                key: 'status',
                header: 'Status',
                mobile: 'badge',
                render: (t) =>
                  t.status === 'cancelled' ? (
                    <Tooltip label={t.cancelReason || 'Cancelled'} multiline w={240}>
                      <Badge color="gray">Cancelled</Badge>
                    </Tooltip>
                  ) : t.closedAt ? (
                    <Tooltip label={`Closed ${fmtDateTime(t.closedAt)}`}>
                      <Badge color="green" leftSection={<IconCircleCheck size={12} />}>Closed</Badge>
                    </Tooltip>
                  ) : (
                    <Badge color="blue">Paid · open</Badge>
                  ),
              },
              { key: 'date', header: 'Date', sort: (t) => t.createdAt, render: (t) => dayjs(t.createdAt).format('DD MMM YYYY') },
              {
                key: 'customer',
                header: 'Customer',
                sort: (t) => customerById[t.customerId]?.name,
                render: (t) => (
                  <div>
                    <Anchor component={Link} to={`/customers/${t.customerId}`} size="sm" fw={500}>{customerById[t.customerId]?.name ?? '—'}</Anchor>
                    <Text size="xs" c="dimmed">{customerById[t.customerId]?.mobile}</Text>
                  </div>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!branchFilter, sort: (t) => branchById[t.branchId]?.name, render: (t) => branchById[t.branchId]?.name ?? '—' },
              { key: 'type', header: 'Type', render: (t) => <Badge color={t.type === 'gold_in_hand' ? 'teal' : 'indigo'}>{TXN_TYPES[t.type]}</Badge> },
              { key: 'net', header: 'Net wt', align: 'right', sort: (t) => t.netWeight, render: (t) => <span className="num">{grams(t.netWeight)}</span> },
              {
                key: 'amount',
                header: 'Amount',
                align: 'right',
                sort: (t) => t.amount,
                render: (t) => <Text size="sm" fw={700} className="num" td={t.status === 'cancelled' ? 'line-through' : undefined}>{inr(t.amount)}</Text>,
              },
              { key: 'cash', header: 'Cash', align: 'right', render: (t) => <span className="num">{inr(t.cashAmount)}</span> },
              { key: 'imps', header: 'IMPS / account', align: 'right', render: (t) => <span className="num">{inr(t.accountAmount)}</span> },
              { key: 'generated', header: 'Generated at', mobile: false, sort: (t) => t.createdAt, render: (t) => <Text size="sm" c="dimmed">{dayjs(t.createdAt).format('hh:mm A')}</Text> },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (t) => (
                  <Group gap={6} justify="flex-end" wrap="nowrap">
                    <Tooltip label="Open invoice">
                      <ActionIcon variant="light" size="lg" component="a" href={`/print/bill/${t.id}`} target="_blank" aria-label="Open invoice">
                        <IconEye size={16} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Print">
                      <ActionIcon variant="default" size="lg" component="a" href={`/print/bill/${t.id}?print=1`} target="_blank" aria-label="Print bill">
                        <IconPrinter size={16} />
                      </ActionIcon>
                    </Tooltip>
                    {t.status === 'paid' && !t.closedAt && (
                      <Button size="xs" variant="light" color="green" leftSection={<IconCircleCheck size={14} />} onClick={() => askClose(t)}>
                        Close
                      </Button>
                    )}
                    {t.status === 'paid' && (
                      <Tooltip label="Cancel bill">
                        <ActionIcon variant="light" color="red" size="lg" onClick={() => setCancelling(t)} aria-label="Cancel bill">
                          <IconX size={16} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </Group>
                ),
              },
            ]}
          />
        </SectionCard>
      </Stack>

      {cancelling && <CancelModal bill={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}
