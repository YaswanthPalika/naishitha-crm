import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Badge, Button, Card, Group, Select, SimpleGrid, Text, TextInput } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconHistory, IconSearch, IconX } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useData } from '../../data/hooks';
import { isGstBill } from '../../data/selectors';
import { fmtDateTime } from '../../lib/format';
import { DataTable } from '../../components/DataTable';
import { Empty, PageHeader, SectionCard } from '../../components/ui';

const ACTION_COLORS = {
  login: 'teal',
  sale_submitted: 'blue',
  sale_approved: 'green',
  sale_rejected: 'red',
  bill_generated: 'gray',
  bill_cancelled: 'red',
  bill_closed: 'green',
  rate_set: 'gold',
  rate_changed: 'orange',
  blacklist: 'red',
  unblacklist: 'green',
  gold_dispatched: 'grape',
};

const label = (action) => action.replace(/_/g, ' ');

export default function AuditLog() {
  const { gstOnly } = useAuth();
  const raw = useData('audit', 'users', 'transactions', 'sales');
  const userById = useMemo(() => Object.fromEntries(raw.users.map((u) => [u.id, u])), [raw.users]);
  // Names come from the (masked) users list. The GST-only admin doesn't see entries about non-GST bills,
  // or sign-ins of accounts hidden from them.
  const audit = useMemo(() => {
    const txnById = Object.fromEntries(raw.transactions.map((t) => [t.id, t]));
    const saleById = Object.fromEntries(raw.sales.map((s) => [s.id, s]));
    const hiddenBill = (t) => t && !isGstBill(t);
    return raw.audit
      .filter((r) => {
        if (!gstOnly) return true;
        if (userById[r.userId]?.hidden && r.action === 'login') return false;
        if (r.entity === 'transactions' && hiddenBill(txnById[r.refId])) return false;
        if (r.entity === 'sales' && hiddenBill(txnById[saleById[r.refId]?.transactionId])) return false;
        return true;
      })
      .map((r) => ({ ...r, userName: userById[r.userId]?.name ?? r.userName }));
  }, [raw.audit, raw.transactions, raw.sales, userById, gstOnly]);
  const d = { audit, loading: raw.loading };
  const [userId, setUserId] = useState(null);
  const [action, setAction] = useState(null);
  const [range, setRange] = useState([null, null]);
  const [q, setQ] = useState('');

  const users = useMemo(() => {
    const m = new Map();
    for (const r of d.audit) if (!m.has(r.userId ?? 'system')) m.set(r.userId ?? 'system', r.userName ?? 'System');
    return [...m.entries()].map(([value, name]) => ({ value, label: name })).sort((a, b) => a.label.localeCompare(b.label));
  }, [d.audit]);
  const actions = useMemo(() => [...new Set(d.audit.map((r) => r.action))].sort().map((a) => ({ value: a, label: label(a) })), [d.audit]);

  const rows = useMemo(() => {
    const [from, to] = range;
    const term = q.trim().toLowerCase();
    return d.audit.filter((r) => {
      if (userId && (r.userId ?? 'system') !== userId) return false;
      if (action && r.action !== action) return false;
      const day = dayjs(r.at).format('YYYY-MM-DD');
      if (from && day < dayjs(from).format('YYYY-MM-DD')) return false;
      if (to && day > dayjs(to).format('YYYY-MM-DD')) return false;
      if (term && ![r.description, r.userName, r.entity, r.action].some((v) => v?.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [d.audit, userId, action, range, q]);

  const filtered = userId || action || range[0] || range[1] || q;
  const clear = () => {
    setUserId(null);
    setAction(null);
    setRange([null, null]);
    setQ('');
  };

  return (
    <>
      <PageHeader title="Audit log" subtitle="Who did what, and when. Every approval, bill, rate change and admin change is recorded." />

      <Card mb="lg">
        <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing="sm">
          <Select label="User" placeholder="All users" data={users} value={userId} onChange={setUserId} clearable allowDeselect searchable />
          <Select label="Action" placeholder="All actions" data={actions} value={action} onChange={setAction} clearable allowDeselect searchable />
          <DatePickerInput type="range" label="Dates" placeholder="Any date" value={range} onChange={setRange} valueFormat="DD MMM YYYY" clearable allowSingleDateInRange />
          <TextInput label="Search" placeholder="Bill no., name, note…" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        </SimpleGrid>
        <Group justify="space-between" mt="sm">
          <Text size="sm" c="dimmed">{rows.length} of {d.audit.length} entries</Text>
          {filtered && (
            <Button variant="subtle" size="xs" color="gray" leftSection={<IconX size={14} />} onClick={clear}>
              Clear filters
            </Button>
          )}
        </Group>
      </Card>

      <SectionCard title="Activity" icon={IconHistory} padding={0}>
        <DataTable
          loading={d.loading}
          rows={rows}
          pageSize={25}
          minWidth={900}
          initialSort={{ key: 'at', dir: 'desc' }}
          empty={<Empty icon={IconHistory} title={filtered ? 'No matching entries' : 'Nothing recorded yet'} description={filtered ? 'Try different filters.' : 'Actions are logged from now on.'} />}
          columns={[
            { key: 'desc', header: 'Description', mobile: 'title', render: (r) => <Text size="sm" maw={380}>{r.description}</Text> },
            { key: 'action', header: 'Action', mobile: 'badge', sort: (r) => r.action, render: (r) => <Badge color={ACTION_COLORS[r.action] ?? 'gray'} tt="capitalize">{label(r.action)}</Badge> },
            { key: 'at', header: 'Date / time', sort: (r) => r.at, render: (r) => <Text size="sm" className="num">{fmtDateTime(r.at)}</Text> },
            { key: 'user', header: 'User', sort: (r) => r.userName, render: (r) => <Text size="sm" fw={500}>{r.userName ?? 'System'}</Text> },
            { key: 'entity', header: 'Record', render: (r) => <Text size="xs" c="dimmed" className="mono">{r.entity}</Text> },
            {
              key: 'change',
              header: 'Change',
              render: (r) =>
                r.oldValue || r.newValue ? (
                  <Text size="xs" className="num">
                    {r.oldValue ?? '—'} → <b>{r.newValue ?? '—'}</b>
                  </Text>
                ) : (
                  <Text size="xs" c="dimmed">—</Text>
                ),
            },
          ]}
        />
      </SectionCard>
    </>
  );
}
