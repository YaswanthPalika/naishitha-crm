import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActionIcon, Anchor, Button, Group, Menu, Modal, NumberInput, Progress, Select, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconCash, IconCircleCheck, IconDots, IconEdit, IconLifebuoy, IconPlus, IconTrashX } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { createRecovery, recordRecovery, updateRecovery } from '../data/services';
import { inScope } from '../data/selectors';
import { fmtDate, inr } from '../lib/format';
import { RECOVERY_PATHS, RECOVERY_STATUS } from '../config';
import { BranchSelect, CustomerSelect } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard, StatusBadge } from '../components/ui';

function CaseModal({ existing, onClose }) {
  const { user, branchId: scopeBranch } = useAuth();
  const d = useData('customers', 'users');
  const create = useAction(createRecovery, { success: 'Recovery case opened' });
  const edit = useAction(updateRecovery, { success: 'Case updated' });
  const [v, setV] = useState({
    branchId: existing?.branchId ?? scopeBranch,
    customerId: existing?.customerId ?? null,
    atRisk: existing?.atRisk ?? '',
    source: existing?.source ?? '',
    path: existing?.path ?? 'cash',
    assigneeId: existing?.assigneeId ?? null,
    notes: existing?.notes ?? '',
  });
  const staff = d.users.filter((u) => u.active && u.branchId === v.branchId).map((u) => ({ value: u.id, label: u.name }));
  const save = async () => {
    const ok = existing
      ? await edit.run(existing.id, { path: v.path, assigneeId: v.assigneeId, notes: v.notes.trim() }, user)
      : await create.run({ ...v, atRisk: Number(v.atRisk) }, user);
    if (ok) onClose();
  };
  return (
    <FormModal onClose={onClose} title={existing ? 'Edit recovery case' : 'Open recovery case'}>
      <Stack>
        {!existing && !scopeBranch && <BranchSelect value={v.branchId} onChange={(b) => setV({ ...v, branchId: b, assigneeId: null })} withAsterisk />}
        {!existing && (
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <CustomerSelect customers={d.customers} value={v.customerId} onChange={(c) => setV({ ...v, customerId: c })} withAsterisk />
            <NumberInput label="Amount at risk" withAsterisk prefix="₹ " min={0} decimalScale={2} value={v.atRisk} onChange={(x) => setV({ ...v, atRisk: x })} />
            <TextInput label="Source / reason" placeholder="e.g. Excess cash paid on bill" value={v.source} onChange={(e) => setV({ ...v, source: e.currentTarget.value })} />
          </SimpleGrid>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select label="Recovery path" data={RECOVERY_PATHS} value={v.path} onChange={(x) => setV({ ...v, path: x })} />
          <Select label="Assignee" placeholder="Unassigned" data={staff} clearable allowDeselect value={v.assigneeId} onChange={(x) => setV({ ...v, assigneeId: x })} />
        </SimpleGrid>
        <Textarea label="Notes" autosize minRows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.currentTarget.value })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={create.loading || edit.loading} disabled={!existing && (!v.branchId || !v.customerId || !(Number(v.atRisk) > 0))}>
            {existing ? 'Save' : 'Open case'}
          </Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Recovery() {
  const { user, branchId, can } = useAuth();
  const d = useData('recoveries', 'customers', 'users', 'branches');
  const record = useAction(recordRecovery, { success: (r) => (r.status === 'recovered' ? 'Fully recovered — case closed' : 'Payment recorded') });
  const update = useAction(updateRecovery, { success: 'Case updated' });
  const [filter, setFilter] = useState('open');
  const [modal, setModal] = useState(null); // { existing? }
  const [paying, setPaying] = useState(null);
  const [amount, setAmount] = useState('');

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const scoped = inScope(d.recoveries, branchId);
  const open = scoped.filter((r) => r.status === 'open' || r.status === 'partial');
  const rows = scoped.filter((r) => (filter === 'all' ? true : filter === 'open' ? open.includes(r) : r.status === filter));
  const outstanding = (r) => r.atRisk - r.recovered;

  return (
    <>
      <PageHeader
        title="Recovery"
        subtitle="Money at risk and what has been recovered."
        actions={
          can('recovery.manage') && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setModal({})}>
              New case
            </Button>
          )
        }
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <StatCard label="Pending recovery" value={inr(open.reduce((s, r) => s + outstanding(r), 0))} icon={IconAlertTriangle} color="red" loading={d.loading} hint={`${open.length} open case(s)`} />
          <StatCard label="Recovered so far" value={inr(scoped.reduce((s, r) => s + r.recovered, 0))} icon={IconCircleCheck} color="green" loading={d.loading} />
          <StatCard label="Written off" value={inr(scoped.filter((r) => r.status === 'written_off').reduce((s, r) => s + outstanding(r), 0))} icon={IconTrashX} color="gray" loading={d.loading} />
        </SimpleGrid>

        <SectionCard
          title="Cases"
          icon={IconLifebuoy}
          padding={0}
          actions={
            <Select
              size="xs"
              w={140}
              aria-label="Show"
              value={filter}
              onChange={setFilter}
              data={[
                { value: 'open', label: 'Open' },
                { value: 'recovered', label: 'Recovered' },
                { value: 'written_off', label: 'Written off' },
                { value: 'all', label: 'All' },
              ]}
            />
          }
        >
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={1000}
            initialSort={{ key: 'outstanding', dir: 'desc' }}
            empty={<Empty icon={IconCircleCheck} title="No recovery cases" description="Nothing is at risk right now." />}
            columns={[
              {
                key: 'customer',
                header: 'Customer',
                mobile: 'title',
                render: (r) => (
                  <>
                    <Anchor component={Link} to={`/customers/${r.customerId}`} size="sm" fw={500}>{customerById[r.customerId]?.name}</Anchor>
                    <Text size="xs" c="dimmed">Opened {fmtDate(r.createdAt)}</Text>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!branchId, render: (r) => branchById[r.branchId]?.name },
              { key: 'source', header: 'Source', render: (r) => <Text size="sm">{r.source}</Text> },
              { key: 'atRisk', header: 'At risk', align: 'right', sort: (r) => r.atRisk, render: (r) => <span className="num">{inr(r.atRisk)}</span> },
              {
                key: 'progress',
                header: 'Recovered',
                mobile: false,
                render: (r) => (
                  <div style={{ minWidth: 140 }}>
                    <Text size="xs" className="num">{inr(r.recovered)}</Text>
                    <Progress value={(r.recovered / r.atRisk) * 100} color="green" size="sm" mt={4} />
                  </div>
                ),
              },
              { key: 'outstanding', header: 'Outstanding', align: 'right', sort: (r) => (['recovered', 'written_off'].includes(r.status) ? -1 : outstanding(r)), render: (r) => <Text size="sm" fw={600} c={outstanding(r) > 0 && r.status !== 'written_off' ? 'red' : undefined} className="num">{inr(outstanding(r))}</Text> },
              { key: 'path', header: 'Path', render: (r) => RECOVERY_PATHS.find((p) => p.value === r.path)?.label },
              { key: 'status', header: 'Status', mobile: 'badge', render: (r) => <StatusBadge status={RECOVERY_STATUS[r.status]} /> },
              { key: 'assignee', header: 'Assignee', render: (r) => (r.assigneeId ? userById[r.assigneeId]?.name : <Text size="sm" c="dimmed">Unassigned</Text>) },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) =>
                  ['open', 'partial'].includes(r.status) && (
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Button size="xs" leftSection={<IconCash size={14} />} onClick={() => { setAmount(''); setPaying(r); }}>
                        Record payment
                      </Button>
                      {can('recovery.manage') && (
                        <Menu position="bottom-end">
                          <Menu.Target>
                            <ActionIcon variant="default" aria-label="More"><IconDots size={16} /></ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item leftSection={<IconEdit size={16} />} onClick={() => setModal({ existing: r })}>Edit case</Menu.Item>
                            {can('recovery.writeoff') && (
                              <Menu.Item
                                color="red"
                                leftSection={<IconTrashX size={16} />}
                                onClick={() =>
                                  modals.openConfirmModal({
                                    title: 'Write off this case?',
                                    children: <Text size="sm">{inr(outstanding(r))} will be recorded as a loss. This cannot be undone.</Text>,
                                    labels: { confirm: 'Write off', cancel: 'Cancel' },
                                    confirmProps: { color: 'red' },
                                    onConfirm: () => update.run(r.id, { status: 'written_off' }, user),
                                  })
                                }
                              >
                                Write off
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      )}
                    </Group>
                  ),
              },
            ]}
          />
        </SectionCard>
      </Stack>

      {modal && <CaseModal existing={modal.existing} onClose={() => setModal(null)} />}

      <Modal opened={!!paying} onClose={() => setPaying(null)} title="Record recovery payment">
        {paying && (
          <Stack>
            <Text size="sm">
              {customerById[paying.customerId]?.name} · outstanding <b>{inr(outstanding(paying))}</b>
            </Text>
            <NumberInput label="Amount received" prefix="₹ " min={0} max={outstanding(paying)} decimalScale={2} value={amount} onChange={setAmount} data-autofocus />
            <Group gap="xs">
              <Button size="xs" variant="light" onClick={() => setAmount(outstanding(paying))}>Full amount</Button>
            </Group>
            <Text size="xs" c="dimmed">The amount is added to today's cash register.</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setPaying(null)}>Cancel</Button>
              <Button loading={record.loading} disabled={!(Number(amount) > 0)} onClick={async () => { if (await record.run(paying.id, Number(amount), user)) setPaying(null); }}>
                Record
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
