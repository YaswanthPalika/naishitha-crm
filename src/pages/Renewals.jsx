import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import dayjs from 'dayjs';
import { Alert, Anchor, Button, Grid, Group, Menu, Modal, NumberInput, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea, ActionIcon } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconCheck, IconCoins, IconDots, IconHourglass, IconInfoCircle, IconLifebuoy, IconPlus, IconRefresh, IconSend, IconX } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { closeRenewal, createRenewal, decideRenewal, moveRenewalToRecovery } from '../data/services';
import { inScope, registerSummary } from '../data/selectors';
import { fmtDateTime, inr, round2, todayKey } from '../lib/format';
import { DEFAULT_RENEWAL_INTEREST, RENEWAL_STATUS } from '../config';
import { CustomerSelect, useWorkingBranch } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard, StatCard, StatusBadge } from '../components/ui';

const EMPTY = { customerId: null, payoff: '', interestPct: DEFAULT_RENEWAL_INTEREST, institution: '', goldDetails: '' };

export default function Renewals() {
  const { user, branchId: scopeBranch, can } = useAuth();
  const { branchId, picker } = useWorkingBranch();
  const d = useData('renewals', 'customers', 'branches', 'registers', 'cash');
  const create = useAction(createRenewal, { success: (r) => `${r.rnNo} submitted for approval` });
  const decide = useAction(decideRenewal, { success: (r) => `${r.rnNo} ${r.status === 'approved' ? 'approved and funded' : 'rejected'}` });
  const close = useAction(closeRenewal, { success: (r) => `${r.rnNo} closed` });
  const toRecovery = useAction(moveRenewalToRecovery, { success: 'Moved to recovery' });

  const [form, setForm] = useState(EMPTY);
  const [filter, setFilter] = useState('active');
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const scoped = inScope(d.renewals, scopeBranch);
  const rows = scoped.filter((r) => (filter === 'all' ? true : filter === 'active' ? ['pending', 'approved'].includes(r.status) : r.status === filter));
  const interest = round2(((Number(form.payoff) || 0) * (Number(form.interestPct) || 0)) / 100);

  const submit = async () => {
    const r = await create.run({ branchId, ...form, payoff: Number(form.payoff), interestPct: Number(form.interestPct) }, user);
    if (r) setForm(EMPTY);
  };

  const approve = (r) => {
    const reg = registerSummary(d.registers, d.cash, r.branchId, todayKey());
    modals.openConfirmModal({
      title: `Approve ${r.rnNo}?`,
      children: (
        <Stack gap={6}>
          <Text size="sm">
            {inr(r.payoff)} will be paid out from the <b>{branchById[r.branchId]?.name}</b> register to settle the {r.institution} loan.
          </Text>
          <Text size="sm" c={!reg.register || reg.balance < r.payoff ? 'red' : 'dimmed'}>
            {reg.register ? `Register balance: ${inr(reg.balance)}` : "Today's register is not open at this branch."}
          </Text>
        </Stack>
      ),
      labels: { confirm: 'Approve & fund', cancel: 'Cancel' },
      onConfirm: () => decide.run(r.id, true, '', user),
    });
  };

  return (
    <>
      <PageHeader title="Renewals" subtitle="Gold-loan payoff and same-day re-pledge." />

      <Stack gap="lg">
        <Alert color="blue" variant="light" icon={<IconInfoCircle size={18} />}>
          <b>How it works:</b> we pay off the customer's existing gold loan → they re-pledge the released gold the same day → that money repays us → the customer pays
          interest (default {DEFAULT_RENEWAL_INTEREST}%). Head office approves each renewal before the payoff is made.
        </Alert>

        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <StatCard label="Awaiting approval" value={scoped.filter((r) => r.status === 'pending').length} icon={IconHourglass} color="yellow" loading={d.loading} />
          <StatCard label="Funded, not yet closed" value={inr(scoped.filter((r) => r.status === 'approved').reduce((s, r) => s + r.payoff, 0))} icon={IconCoins} color="blue" loading={d.loading} />
          <StatCard
            label="Interest earned this month"
            value={inr(scoped.filter((r) => r.status === 'closed' && dayjs(r.createdAt).isSame(dayjs(), 'month')).reduce((s, r) => s + r.interest, 0))}
            icon={IconRefresh}
            color="green"
            loading={d.loading}
          />
        </SimpleGrid>

        <SectionCard title="New renewal" icon={IconPlus}>
          <Stack>
            {picker}
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, md: 6 }}>
                <CustomerSelect
                  customers={d.customers}
                  value={form.customerId}
                  onChange={(v) => setForm({ ...form, customerId: v })}
                  withAsterisk
                  description={<>New customer? <Anchor component={Link} to="/walk-in" size="xs">Add via walk-in</Anchor> first.</>}
                />
              </Grid.Col>
              <Grid.Col span={{ base: 12, sm: 6, md: 2 }}>
                <NumberInput label="Loan payoff" withAsterisk prefix="₹ " min={0} decimalScale={2} value={form.payoff} onChange={(v) => setForm({ ...form, payoff: v })} />
              </Grid.Col>
              <Grid.Col span={{ base: 6, md: 2 }}>
                <NumberInput label="Interest %" min={0} max={10} decimalScale={2} value={form.interestPct} onChange={(v) => setForm({ ...form, interestPct: v })} />
              </Grid.Col>
              <Grid.Col span={{ base: 6, md: 2 }}>
                <TextInput label="Interest" value={inr(interest)} readOnly variant="filled" />
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <TextInput label="Institution / loan source" withAsterisk placeholder="e.g. Muthoot Finance, loan a/c 12345" value={form.institution} onChange={(e) => setForm({ ...form, institution: e.currentTarget.value })} />
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <TextInput label="Gold details" placeholder="e.g. 2 bangles, 1 chain ~45 g" value={form.goldDetails} onChange={(e) => setForm({ ...form, goldDetails: e.currentTarget.value })} />
              </Grid.Col>
            </Grid>
            <Group justify="flex-end">
              <Button leftSection={<IconSend size={16} />} onClick={submit} loading={create.loading} disabled={!branchId || !form.customerId || !(Number(form.payoff) > 0) || !form.institution.trim()}>
                Submit for approval
              </Button>
            </Group>
          </Stack>
        </SectionCard>

        <SectionCard
          title="Renewals"
          icon={IconRefresh}
          padding={0}
          actions={
            <SegmentedControl
              size="xs"
              value={filter}
              onChange={setFilter}
              data={[
                { value: 'active', label: 'Active' },
                { value: 'closed', label: 'Closed' },
                { value: 'in_recovery', label: 'In recovery' },
                { value: 'rejected', label: 'Rejected' },
                { value: 'all', label: 'All' },
              ]}
            />
          }
        >
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={980}
            initialSort={{ key: 'date', dir: 'desc' }}
            empty={<Empty icon={IconRefresh} title="No renewals" />}
            columns={[
              { key: 'no', header: 'RN #', render: (r) => <Text className="mono">{r.rnNo}</Text> },
              { key: 'date', header: 'Date', sort: (r) => r.createdAt, render: (r) => fmtDateTime(r.createdAt) },
              {
                key: 'customer',
                header: 'Customer',
                render: (r) => (
                  <>
                    <Anchor component={Link} to={`/customers/${r.customerId}`} size="sm" fw={500}>{customerById[r.customerId]?.name}</Anchor>
                    <Text size="xs" c="dimmed">{r.institution}</Text>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!scopeBranch, render: (r) => branchById[r.branchId]?.name },
              { key: 'payoff', header: 'Payoff', align: 'right', sort: (r) => r.payoff, render: (r) => <span className="num">{inr(r.payoff)}</span> },
              { key: 'interest', header: 'Interest', align: 'right', render: (r) => <span className="num">{inr(r.interest)} <Text span size="xs" c="dimmed">({r.interestPct}%)</Text></span> },
              { key: 'status', header: 'Status', render: (r) => <><StatusBadge status={RENEWAL_STATUS[r.status]} />{r.decisionNote && <Text size="xs" c="dimmed" mt={2}>{r.decisionNote}</Text>}</> },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (r) => (
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    {r.status === 'pending' && can('renewal.decide') && (
                      <>
                        <Button size="xs" color="green" leftSection={<IconCheck size={14} />} onClick={() => approve(r)}>Approve</Button>
                        <Button size="xs" variant="default" leftSection={<IconX size={14} />} onClick={() => { setReason(''); setRejecting(r); }}>Reject</Button>
                      </>
                    )}
                    {r.status === 'pending' && !can('renewal.decide') && <Text size="xs" c="dimmed">Waiting for head office</Text>}
                    {r.status === 'approved' && can('renewal.close') && (
                      <>
                        <Button
                          size="xs"
                          onClick={() =>
                            modals.openConfirmModal({
                              title: `Close ${r.rnNo}?`,
                              children: <Text size="sm">Confirm that {inr(r.payoff + r.interest)} (payoff + interest) has been received into today's register.</Text>,
                              labels: { confirm: 'Received — close', cancel: 'Cancel' },
                              onConfirm: () => close.run(r.id, user),
                            })
                          }
                        >
                          Mark repaid
                        </Button>
                        <Menu position="bottom-end">
                          <Menu.Target>
                            <ActionIcon variant="default" aria-label="More"><IconDots size={16} /></ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
                            <Menu.Item
                              color="red"
                              leftSection={<IconLifebuoy size={16} />}
                              onClick={() =>
                                modals.openConfirmModal({
                                  title: 'Move to recovery?',
                                  children: <Text size="sm">Use this when the customer could not re-pledge and the money is at risk. A recovery case for {inr(r.payoff + r.interest)} will be opened.</Text>,
                                  labels: { confirm: 'Move to recovery', cancel: 'Cancel' },
                                  confirmProps: { color: 'red' },
                                  onConfirm: () => toRecovery.run(r.id, user),
                                })
                              }
                            >
                              Move to recovery
                            </Menu.Item>
                          </Menu.Dropdown>
                        </Menu>
                      </>
                    )}
                  </Group>
                ),
              },
            ]}
          />
        </SectionCard>
      </Stack>

      <Modal opened={!!rejecting} onClose={() => setRejecting(null)} title={`Reject ${rejecting?.rnNo ?? ''}`}>
        <Stack>
          <Textarea label="Reason" withAsterisk autosize minRows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button color="red" disabled={!reason.trim()} loading={decide.loading} onClick={async () => { if (await decide.run(rejecting.id, false, reason, user)) setRejecting(null); }}>
              Reject
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
