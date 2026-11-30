import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Badge, Button, Group, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconBan, IconSearch, IconShieldCheck } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { blacklistCustomer, removeFromBlacklist } from '../../data/services';
import { fmtDateTime } from '../../lib/format';
import { CustomerSelect } from '../../components/pickers';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard } from '../../components/ui';

function AddModal({ customers, onClose }) {
  const { user } = useAuth();
  const block = useAction(blacklistCustomer, { success: (c) => `${c.name} has been blacklisted` });
  const [customerId, setCustomerId] = useState(null);
  const [reason, setReason] = useState('');
  const candidates = customers.filter((c) => !c.blacklisted);

  return (
    <FormModal title="Add to blacklist" onClose={onClose} size="md">
      <Stack>
        <Text size="sm" c="dimmed">A blacklisted customer cannot sell gold or get an estimate at any branch until head office removes them.</Text>
        <CustomerSelect customers={candidates} value={customerId} onChange={setCustomerId} withAsterisk comboboxProps={{ withinPortal: true }} />
        <Textarea label="Reason" withAsterisk autosize minRows={2} placeholder="e.g. fake gold, ID mismatch, police complaint" value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end" grow>
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button
            color="red"
            leftSection={<IconBan size={16} />}
            disabled={!customerId || !reason.trim()}
            loading={block.loading}
            onClick={async () => {
              if (await block.run(customerId, reason.trim(), user)) onClose();
            }}
          >
            Blacklist
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Blacklist() {
  const { user } = useAuth();
  const d = useData('customers', 'users');
  const unblock = useAction(removeFromBlacklist, { success: (c) => `${c.name} removed from the blacklist` });
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');

  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const listed = d.customers.filter((c) => c.blacklisted);
  const term = q.trim().toLowerCase();
  const rows = listed.filter((c) => !term || [c.name, c.mobile, c.code, c.blacklistReason].some((v) => v?.toLowerCase().includes(term)));

  const remove = (c) =>
    modals.openConfirmModal({
      title: 'Remove from blacklist?',
      children: <Text size="sm">{c.name} ({c.mobile}) will be able to sell gold again.</Text>,
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'green' },
      onConfirm: () => unblock.run(c.id, user),
    });

  return (
    <>
      <PageHeader
        title="Blacklist"
        subtitle="Customers who must not be served at any branch."
        actions={
          <Button color="red" leftSection={<IconBan size={16} />} onClick={() => setAdding(true)}>
            Add to blacklist
          </Button>
        }
      />

      <SectionCard
        title={`${listed.length} blacklisted customer(s)`}
        icon={IconBan}
        padding={0}
      >
        {listed.length > 0 && (
          <TextInput
            m="sm"
            placeholder="Search name, mobile, code or reason"
            leftSection={<IconSearch size={16} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
          />
        )}
        <DataTable
          loading={d.loading}
          rows={rows}
          minWidth={820}
          initialSort={{ key: 'date', dir: 'desc' }}
          empty={
            <Empty icon={IconShieldCheck} title={q ? 'No match' : 'No blacklisted customers'} description={q ? 'Try a different search.' : 'All customers are currently in good standing.'} />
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
                  <Text size="xs" c="dimmed" className="mono">{c.code}</Text>
                </div>
              ),
            },
            { key: 'badge', header: 'Status', mobile: 'badge', render: () => <Badge color="red" variant="filled">Blacklisted</Badge> },
            { key: 'mobile', header: 'Mobile', render: (c) => <Anchor href={`tel:${c.mobile}`} size="sm" className="num">{c.mobile}</Anchor> },
            { key: 'reason', header: 'Reason', render: (c) => <Text size="sm" lineClamp={2} maw={300}>{c.blacklistReason || '—'}</Text> },
            { key: 'by', header: 'Blacklisted by', render: (c) => userById[c.blacklistedBy]?.name ?? '—' },
            { key: 'date', header: 'Date', sort: (c) => c.blacklistedAt, render: (c) => <Text size="sm">{fmtDateTime(c.blacklistedAt)}</Text> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (c) => (
                <Button size="xs" variant="light" color="green" leftSection={<IconShieldCheck size={14} />} onClick={() => remove(c)}>
                  Remove
                </Button>
              ),
            },
          ]}
        />
      </SectionCard>

      {adding && <AddModal customers={d.customers} onClose={() => setAdding(false)} />}
    </>
  );
}
