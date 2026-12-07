import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { Alert, Anchor, Badge, Button, Group, Paper, Select, SimpleGrid, Stack, Tabs, Text, Textarea, TextInput } from '@mantine/core';
import { IconAlertTriangle, IconBan, IconCalendarPlus, IconHistory, IconSearch, IconShieldCheck } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { blacklistCustomer, removeFromBlacklist } from '../../data/services';
import { billsFor } from '../../data/selectors';
import { fmtDate, fmtDateTime, inr } from '../../lib/format';
import { CustomerSelect } from '../../components/pickers';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../../components/ui';

const CATEGORIES = [
  { value: 'fake_gold', label: 'Fake / spurious gold', color: 'red' },
  { value: 'stolen', label: 'Stolen gold / police case', color: 'grape' },
  { value: 'kyc_fraud', label: 'ID or KYC fraud', color: 'orange' },
  { value: 'abusive', label: 'Abusive behaviour', color: 'pink' },
  { value: 'cancellations', label: 'Repeated cancellations', color: 'yellow' },
  { value: 'other', label: 'Other', color: 'gray' },
];
const categoryOf = (c) => CATEGORIES.find((x) => x.value === (c?.blacklistCategory || 'other')) ?? CATEGORIES[CATEGORIES.length - 1];

/** Bills and value per customer (GST admin counts GST bills only). */
function useCustomerStats(transactions, gstOnly) {
  return useMemo(() => {
    const m = {};
    for (const t of billsFor(transactions, gstOnly)) {
      if (t.status !== 'paid') continue;
      const s = (m[t.customerId] ??= { bills: 0, value: 0 });
      s.bills += 1;
      s.value += Number(t.amount) || 0;
    }
    return m;
  }, [transactions, gstOnly]);
}

function PreviewRow({ k, v }) {
  return (
    <div>
      <Text size="xs" c="dimmed">{k}</Text>
      <Text size="sm" fw={600}>{v || '—'}</Text>
    </div>
  );
}

function AddModal({ customers, branchById, stats, onClose }) {
  const { user } = useAuth();
  const block = useAction(blacklistCustomer, { success: (c) => `${c.name} has been blacklisted` });
  const [customerId, setCustomerId] = useState(null);
  const [category, setCategory] = useState(null);
  const [reason, setReason] = useState('');
  const candidates = customers.filter((c) => !c.blacklisted);
  const picked = customers.find((c) => c.id === customerId);
  const st = picked ? stats[picked.id] ?? { bills: 0, value: 0 } : null;

  return (
    <FormModal title="Add to blacklist" onClose={onClose} size="md">
      <Stack>
        <Text size="sm" c="dimmed">A blacklisted customer cannot sell gold or get an estimate at any branch until head office removes them.</Text>
        <CustomerSelect customers={candidates} value={customerId} onChange={setCustomerId} withAsterisk comboboxProps={{ withinPortal: true }} />
        {picked && (
          <Paper withBorder p="sm" radius="md" bg="var(--mantine-color-red-light)">
            <Text size="xs" fw={700} tt="uppercase" c="red.8" mb={6}>Check this is the right person</Text>
            <SimpleGrid cols={2} spacing="xs" verticalSpacing={6}>
              <PreviewRow k="Name" v={picked.name} />
              <PreviewRow k="Mobile" v={picked.mobile} />
              <PreviewRow k="Customer code" v={picked.code} />
              <PreviewRow k="Home branch" v={branchById[picked.branchId]?.name} />
              <PreviewRow k="Bills" v={`${st.bills} · ${inr(st.value)}`} />
              <PreviewRow k="Last visit" v={picked.lastVisitAt ? fmtDate(picked.lastVisitAt) : 'Never'} />
            </SimpleGrid>
          </Paper>
        )}
        <Select
          label="Reason"
          placeholder="Select a reason"
          withAsterisk
          data={CATEGORIES.map(({ value, label }) => ({ value, label }))}
          value={category}
          onChange={setCategory}
          comboboxProps={{ withinPortal: true }}
        />
        <Textarea
          label="Details"
          description="Optional"
          autosize
          minRows={2}
          placeholder="What happened? e.g. 22K chain tested as gold-plated copper on 3 Dec at Gajuwaka"
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
        />
        <Group justify="flex-end" grow>
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button
            color="red"
            leftSection={<IconBan size={16} />}
            disabled={!customerId || !category}
            loading={block.loading}
            onClick={async () => {
              if (await block.run(customerId, reason.trim(), user, category)) onClose();
            }}
          >
            Blacklist
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

function RemoveModal({ customer, onClose }) {
  const { user } = useAuth();
  const unblock = useAction(removeFromBlacklist, { success: (c) => `${c.name} removed from the blacklist` });
  const [reason, setReason] = useState('');
  return (
    <FormModal title="Remove from blacklist" onClose={onClose} size="md">
      <Stack>
        <Text size="sm">
          <b>{customer.name}</b> ({customer.mobile}) will be able to sell gold again at every branch.
        </Text>
        <Paper withBorder p="sm" radius="md">
          <Text size="xs" c="dimmed">Blacklisted for</Text>
          <Text size="sm">
            <Badge size="sm" color={categoryOf(customer).color} mr={6}>{categoryOf(customer).label}</Badge>
            {customer.blacklistReason || '—'}
          </Text>
        </Paper>
        <Textarea
          label="Why is this being removed?"
          withAsterisk
          autosize
          minRows={2}
          placeholder="e.g. Police cleared the customer; purity dispute settled"
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
          data-autofocus
        />
        <Group justify="flex-end" grow>
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button
            color="green"
            leftSection={<IconShieldCheck size={16} />}
            disabled={!reason.trim()}
            loading={unblock.loading}
            onClick={async () => {
              if (await unblock.run(customer.id, user, reason.trim())) onClose();
            }}
          >
            Remove from blacklist
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Blacklist() {
  const { gstOnly } = useAuth();
  const d = useData('customers', 'users', 'branches', 'transactions', 'audit');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [tab, setTab] = useState('list');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState(null);

  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const stats = useCustomerStats(d.transactions, gstOnly);

  const listed = d.customers.filter((c) => c.blacklisted);
  const term = q.trim().toLowerCase();
  const rows = listed.filter(
    (c) =>
      (!cat || categoryOf(c).value === cat) &&
      (!term || [c.name, c.mobile, c.code, c.blacklistReason].some((v) => v?.toLowerCase().includes(term))),
  );

  const monthStart = dayjs().startOf('month');
  const addedThisMonth = listed.filter((c) => c.blacklistedAt && !dayjs(c.blacklistedAt).isBefore(monthStart)).length;
  const reasonCounts = {};
  for (const c of listed) reasonCounts[categoryOf(c).value] = (reasonCounts[categoryOf(c).value] ?? 0) + 1;
  const [topValue, topN] = Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])[0] ?? [];
  const topReason = topValue ? { label: CATEGORIES.find((x) => x.value === topValue).label, n: topN } : null;

  const history = useMemo(
    () => d.audit.filter((a) => a.action === 'blacklist' || a.action === 'unblacklist').sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')),
    [d.audit],
  );

  return (
    <>
      <PageHeader
        title="Blacklist"
        subtitle="Customers who must not be served at any branch. Walk-in, estimates and sales are blocked for them."
        actions={
          <Button color="red" leftSection={<IconBan size={16} />} onClick={() => setAdding(true)}>
            Add to blacklist
          </Button>
        }
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 1, xs: 3 }}>
          <StatCard label="Blacklisted now" value={listed.length} icon={IconBan} color="red" loading={d.loading} hint="Blocked at every branch" />
          <StatCard label="Added this month" value={addedThisMonth} icon={IconCalendarPlus} color="orange" loading={d.loading} hint={monthStart.format('MMMM YYYY')} />
          <StatCard label="Top reason" value={topReason ? topReason.label : '—'} icon={IconAlertTriangle} color="grape" loading={d.loading} hint={topReason ? `${topReason.n} customer${topReason.n === 1 ? '' : 's'}` : 'No one blacklisted'} />
        </SimpleGrid>

        <Tabs value={tab} onChange={setTab} keepMounted={false}>
          <Tabs.List mb="md">
            <Tabs.Tab value="list" leftSection={<IconBan size={16} />}>Blacklisted ({listed.length})</Tabs.Tab>
            <Tabs.Tab value="history" leftSection={<IconHistory size={16} />}>History ({history.length})</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="list">
            <SectionCard title={`${rows.length} of ${listed.length} customer(s)`} icon={IconBan} padding={0}>
              {listed.length > 0 && (
                <Group m="sm" gap="sm" wrap="wrap" grow>
                  <TextInput placeholder="Search name, mobile, code or details" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} miw={220} />
                  <Select placeholder="All reasons" clearable data={CATEGORIES.map(({ value, label }) => ({ value, label }))} value={cat} onChange={setCat} miw={200} />
                </Group>
              )}
              <DataTable
                loading={d.loading}
                rows={rows}
                minWidth={980}
                initialSort={{ key: 'date', dir: 'desc' }}
                empty={
                  <Empty
                    icon={IconShieldCheck}
                    title={q || cat ? 'No match' : 'No blacklisted customers'}
                    description={q || cat ? 'Try a different search or reason.' : 'All customers are currently in good standing.'}
                  />
                }
                columns={[
                  {
                    key: 'name',
                    header: 'Customer',
                    mobile: 'title',
                    sort: (c) => c.name,
                    render: (c) => (
                      <div>
                        <Anchor component={Link} to={`/customers/${c.id}`} size="sm" fw={600}>{c.name}</Anchor>
                        <Text size="xs" c="dimmed">
                          <Anchor href={`tel:${c.mobile}`} size="xs" c="dimmed" className="num">{c.mobile}</Anchor> · <span className="mono">{c.code}</span>
                        </Text>
                      </div>
                    ),
                  },
                  { key: 'category', header: 'Reason', mobile: 'badge', sort: (c) => categoryOf(c).label, render: (c) => <Badge color={categoryOf(c).color} variant="light">{categoryOf(c).label}</Badge> },
                  { key: 'details', header: 'Details', render: (c) => <Text size="sm" lineClamp={2} maw={280}>{c.blacklistReason || '—'}</Text> },
                  { key: 'branch', header: 'Home branch', sort: (c) => branchById[c.branchId]?.name ?? '', render: (c) => branchById[c.branchId]?.name ?? '—' },
                  {
                    key: 'bills',
                    header: 'Bills',
                    align: 'right',
                    sort: (c) => stats[c.id]?.value ?? 0,
                    render: (c) => (
                      <div>
                        <Text size="sm" className="num">{stats[c.id]?.bills ?? 0}</Text>
                        <Text size="xs" c="dimmed" className="num">{inr(stats[c.id]?.value ?? 0)}</Text>
                      </div>
                    ),
                  },
                  {
                    key: 'date',
                    header: 'Blacklisted',
                    sort: (c) => c.blacklistedAt ?? '',
                    render: (c) => (
                      <div>
                        <Text size="sm">{c.blacklistedAt ? fmtDate(c.blacklistedAt) : '—'}</Text>
                        <Text size="xs" c="dimmed">by {userById[c.blacklistedBy]?.name ?? '—'}</Text>
                      </div>
                    ),
                  },
                  {
                    key: 'actions',
                    header: '',
                    align: 'right',
                    render: (c) => (
                      <Button size="xs" variant="light" color="green" leftSection={<IconShieldCheck size={14} />} onClick={() => setRemoving(c)}>
                        Remove
                      </Button>
                    ),
                  },
                ]}
              />
            </SectionCard>
          </Tabs.Panel>

          <Tabs.Panel value="history">
            <SectionCard title="Blacklist history" icon={IconHistory} padding={0}>
              <Alert variant="light" color="gray" m="sm" p="xs">
                <Text size="xs">Every add and removal, newest first. Entries made before the audit log existed are not shown.</Text>
              </Alert>
              <DataTable
                loading={d.loading}
                rows={history}
                minWidth={760}
                pageSize={15}
                empty={<Empty icon={IconHistory} title="No history yet" description="Adds and removals will appear here." />}
                columns={[
                  {
                    key: 'customer',
                    header: 'Customer',
                    mobile: 'title',
                    render: (a) =>
                      customerById[a.refId] ? (
                        <Anchor component={Link} to={`/customers/${a.refId}`} size="sm" fw={600}>{customerById[a.refId].name}</Anchor>
                      ) : (
                        <Text size="sm" c="dimmed">Unknown customer</Text>
                      ),
                  },
                  {
                    key: 'action',
                    header: 'Action',
                    mobile: 'badge',
                    render: (a) => (a.action === 'blacklist' ? <Badge color="red">Blacklisted</Badge> : <Badge color="green">Removed</Badge>),
                  },
                  { key: 'details', header: 'Details', render: (a) => <Text size="sm" lineClamp={2} maw={360}>{a.description}</Text> },
                  { key: 'by', header: 'By', render: (a) => userById[a.userId]?.name ?? a.userName ?? '—' },
                  { key: 'at', header: 'When', render: (a) => <Text size="sm">{fmtDateTime(a.at)}</Text> },
                ]}
              />
            </SectionCard>
          </Tabs.Panel>
        </Tabs>
      </Stack>

      {adding && <AddModal customers={d.customers} branchById={branchById} stats={stats} onClose={() => setAdding(false)} />}
      {removing && <RemoveModal customer={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}
