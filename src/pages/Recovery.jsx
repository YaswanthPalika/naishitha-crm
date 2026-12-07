import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActionIcon, Alert, Anchor, Badge, Button, Group, Menu, NumberInput, Paper, Progress, ScrollArea, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconBuildingStore, IconCash, IconCircleCheck, IconDots, IconEdit, IconLifebuoy, IconLockOpen, IconPlus, IconTrashX } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { createRecovery, recordRecovery, updateRecovery } from '../data/services';
import { inScope } from '../data/selectors';
import { fmtDate, inr, todayKey } from '../lib/format';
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
  });
  const staff = d.users.filter((u) => u.active && u.branchId === v.branchId).map((u) => ({ value: u.id, label: u.name }));
  const save = async () => {
    const ok = existing
      ? await edit.run(existing.id, { path: v.path, assigneeId: v.assigneeId }, user)
      : await create.run({ ...v, atRisk: Number(v.atRisk) }, user);
    if (ok) onClose();
  };
  return (
    <FormModal onClose={onClose} title={existing ? 'Edit recovery case' : 'Open recovery case'}>
      <Stack>
        {!existing && !scopeBranch && <BranchSelect description="The branch that has to recover this money" value={v.branchId} onChange={(b) => setV({ ...v, branchId: b, assigneeId: null })} withAsterisk />}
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
  const d = useData('recoveries', 'customers', 'users', 'branches', 'registers');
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
  const isOpen = (r) => r.status === 'open' || r.status === 'partial';
  const open = scoped.filter(isOpen);
  const count = (f) => scoped.filter((r) => (f === 'all' ? true : f === 'open' ? isOpen(r) : r.status === f)).length;
  const rows = scoped.filter((r) => (filter === 'all' ? true : filter === 'open' ? isOpen(r) : r.status === filter));
  const outstanding = (r) => r.atRisk - r.recovered;
  const pathLabel = (r) => RECOVERY_PATHS.find((p) => p.value === r.path)?.label;

  // A payment goes into today's cash register, so it has to be open.
  const today = todayKey();
  const registerOpen = (bId) => d.registers.some((g) => g.branchId === bId && g.date === today && !g.closedAt);
  const branchRegisterClosed = branchId && !d.loading && !registerOpen(branchId) && open.length > 0;
  const headOffice = can('recovery.writeoff');
  // Head office on "All branches": per-branch picture, and which branches can't take payments right now.
  const byBranch = branchId ? [] : d.branches
    .map((b) => {
      const mine = d.recoveries.filter((r) => r.branchId === b.id);
      const o = mine.filter(isOpen);
      return { id: b.id, name: b.name, open: o.length, outstanding: o.reduce((t, r) => t + outstanding(r), 0), recovered: mine.reduce((t, r) => t + r.recovered, 0), registerOpen: registerOpen(b.id) };
    })
    .filter((b) => b.open || b.recovered);
  const closedWithCases = byBranch.filter((b) => b.open && !b.registerOpen);

  return (
    <>
      <PageHeader
        title="Recovery"
        subtitle={branchId ? "Money the branch has to get back from customers. Payments recorded here go into today's cash register." : "Money every branch has to get back from customers. A payment goes into that branch's cash register for today."}
        actions={
          can('recovery.manage') && (
            <Button leftSection={<IconPlus size={16} />} onClick={() => setModal({})}>
              New case
            </Button>
          )
        }
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 1, xs: 3 }}>
          <StatCard label="Still to recover" value={inr(open.reduce((s, r) => s + outstanding(r), 0))} icon={IconAlertTriangle} color="red" loading={d.loading} hint={`${open.length} open case${open.length === 1 ? '' : 's'}`} />
          <StatCard label="Recovered so far" value={inr(scoped.reduce((s, r) => s + r.recovered, 0))} icon={IconCircleCheck} color="green" loading={d.loading} hint={`${count('recovered')} case${count('recovered') === 1 ? '' : 's'} fully recovered`} />
          <StatCard label="Written off" value={inr(scoped.filter((r) => r.status === 'written_off').reduce((s, r) => s + outstanding(r), 0))} icon={IconTrashX} color="gray" loading={d.loading} hint="Only head office can write off" />
        </SimpleGrid>

        {!d.loading && closedWithCases.length > 0 && (
          <Alert color="orange" icon={<IconLockOpen size={18} />} title="Some branches can't take recovery payments yet">
            <Group justify="space-between" gap="sm">
              <Text size="sm">Today's register is not open at: <b>{closedWithCases.map((b) => b.name).join(', ')}</b>.</Text>
              <Button size="xs" variant="light" color="orange" component={Link} to="/funds">Go to Funds</Button>
            </Group>
          </Alert>
        )}

        {byBranch.length > 1 && (
          <SectionCard title="By branch" icon={IconBuildingStore} padding={0}>
            <DataTable
              rows={byBranch}
              minWidth={560}
              initialSort={{ key: 'outstanding', dir: 'desc' }}
              columns={[
                { key: 'name', header: 'Branch', mobile: 'title', sort: (b) => b.name, render: (b) => <Text size="sm" fw={500}>{b.name}</Text> },
                { key: 'open', header: 'Open cases', align: 'right', sort: (b) => b.open, render: (b) => <span className="num">{b.open}</span> },
                { key: 'outstanding', header: 'Still to recover', align: 'right', sort: (b) => b.outstanding, render: (b) => <Text size="sm" fw={600} c={b.outstanding > 0 ? 'red' : 'dimmed'} className="num">{inr(b.outstanding)}</Text> },
                { key: 'recovered', header: 'Recovered', align: 'right', sort: (b) => b.recovered, render: (b) => <Text size="sm" c="green.7" className="num">{inr(b.recovered)}</Text> },
                { key: 'reg', header: "Today's register", mobile: 'badge', render: (b) => (b.registerOpen ? <Badge color="green" variant="light">Open</Badge> : <Badge color="orange" variant="light">Not open</Badge>) },
              ]}
            />
          </SectionCard>
        )}

        {branchRegisterClosed && (
          <Alert color="orange" icon={<IconLockOpen size={18} />} title="Today's cash register is not open">
            <Group justify="space-between" gap="sm">
              <Text size="sm">Open it in Funds before recording a recovery payment.</Text>
              <Button size="xs" variant="light" color="orange" component={Link} to="/funds">Go to Funds</Button>
            </Group>
          </Alert>
        )}

        <SectionCard title="Cases" icon={IconLifebuoy} padding={0}>
          <ScrollArea type="never" px="sm" pt="sm">
            <SegmentedControl
              size="xs"
              value={filter}
              onChange={setFilter}
              data={[
                { value: 'open', label: `Open ${count('open')}` },
                { value: 'recovered', label: `Recovered ${count('recovered')}` },
                { value: 'written_off', label: `Written off ${count('written_off')}` },
                { value: 'all', label: `All ${count('all')}` },
              ]}
            />
          </ScrollArea>
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={900}
            initialSort={{ key: 'outstanding', dir: 'desc' }}
            empty={<Empty icon={IconCircleCheck} title={filter === 'open' ? 'No open cases' : 'No cases'} description={filter === 'open' ? 'Nothing is waiting to be recovered.' : undefined} />}
            columns={[
              {
                key: 'customer',
                header: 'Customer',
                mobile: 'title',
                render: (r) => (
                  <>
                    <Anchor component={Link} to={`/customers/${r.customerId}`} size="sm" fw={600}>{customerById[r.customerId]?.name}</Anchor>
                    <Text size="xs" c="dimmed">{customerById[r.customerId]?.mobile} · opened {fmtDate(r.createdAt)}</Text>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!branchId, render: (r) => branchById[r.branchId]?.name },
              {
                key: 'source',
                header: 'Reason',
                render: (r) => (
                  <>
                    <Text size="sm">{r.source || '—'}</Text>
                    <Text size="xs" c="dimmed">{pathLabel(r)}</Text>
                  </>
                ),
              },
              {
                key: 'progress',
                header: 'Recovered',
                sort: (r) => r.recovered / (r.atRisk || 1),
                render: (r) => (
                  <div style={{ minWidth: 150 }}>
                    <Text size="xs" className="num">
                      <b>{inr(r.recovered)}</b> of {inr(r.atRisk)}
                    </Text>
                    <Progress value={(r.recovered / r.atRisk) * 100} color="green" size="sm" mt={4} />
                  </div>
                ),
              },
              {
                key: 'outstanding',
                header: 'Outstanding',
                align: 'right',
                sort: (r) => (isOpen(r) ? outstanding(r) : -1),
                render: (r) => <Text size="sm" fw={700} c={isOpen(r) && outstanding(r) > 0 ? 'red' : 'dimmed'} className="num">{isOpen(r) ? inr(outstanding(r)) : '—'}</Text>,
              },
              { key: 'status', header: 'Status', mobile: 'badge', render: (r) => <StatusBadge status={RECOVERY_STATUS[r.status]} /> },
              { key: 'assignee', header: 'Follow-up by', render: (r) => (r.assigneeId ? userById[r.assigneeId]?.name : <Text size="sm" c="dimmed">Unassigned</Text>) },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) =>
                  isOpen(r) && (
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
                            {headOffice && (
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

      <FormModal opened={!!paying} onClose={() => setPaying(null)} title="Record recovery payment" size="md">
        {paying && (
          <Stack>
            <Text size="sm">
              <b>{customerById[paying.customerId]?.name}</b> · {paying.source}
              {!branchId && <Text span c="dimmed"> · {branchById[paying.branchId]?.name} branch</Text>}
            </Text>
            <SimpleGrid cols={3} spacing="xs">
              {[
                ['At risk', paying.atRisk],
                ['Recovered', paying.recovered],
                ['Outstanding', outstanding(paying)],
              ].map(([k, v]) => (
                <Paper key={k} withBorder p="xs" radius="md">
                  <Text size="xs" c="dimmed">{k}</Text>
                  <Text size="sm" fw={700} className="num" c={k === 'Outstanding' ? 'red' : undefined}>{inr(v)}</Text>
                </Paper>
              ))}
            </SimpleGrid>
            <NumberInput label="Amount received now" prefix="₹ " min={0} max={outstanding(paying)} decimalScale={2} thousandSeparator="," value={amount} onChange={setAmount} data-autofocus withAsterisk />
            <Group gap="xs">
              <Button size="xs" variant="light" onClick={() => setAmount(outstanding(paying))}>Full amount</Button>
              {Number(amount) > 0 && Number(amount) <= outstanding(paying) && (
                <Text size="sm" c="dimmed">
                  {Number(amount) >= outstanding(paying) - 0.001 ? 'This closes the case.' : <>Still to recover after this: <b className="num">{inr(outstanding(paying) - Number(amount))}</b></>}
                </Text>
              )}
            </Group>
            {!registerOpen(paying.branchId) ? (
              <Alert color="orange" p="xs">
                Today's cash register at <b>{branchById[paying.branchId]?.name}</b> is not open. <Anchor component={Link} to="/funds" size="sm">Open it in Funds</Anchor> first.
              </Alert>
            ) : (
              <Text size="xs" c="dimmed">The amount is added to today's cash register at {branchById[paying.branchId]?.name ?? 'the branch'} as "Recovery".</Text>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setPaying(null)}>Cancel</Button>
              <Button loading={record.loading} disabled={!(Number(amount) > 0) || !registerOpen(paying.branchId)} onClick={async () => { if (await record.run(paying.id, Number(amount), user)) setPaying(null); }}>
                Record payment
              </Button>
            </Group>
          </Stack>
        )}
      </FormModal>
    </>
  );
}
