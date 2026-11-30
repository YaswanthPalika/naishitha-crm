import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Badge, Button, Card, Grid, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Table, Text, TextInput } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import {
  IconArrowDownLeft, IconArrowUpRight, IconBuildingStore, IconCalendar, IconCash, IconLock, IconLockOpen, IconPlus, IconReceipt, IconWallet,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { addManualCash, closeRegister, openRegister } from '../data/services';
import { lastClosing, registerSummary } from '../data/selectors';
import { fmtDate, fmtDateTime, fmtTime, inr, todayKey } from '../lib/format';
import { CASH_CATEGORIES } from '../config';
import { BranchSelect } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard, StatCard } from '../components/ui';

const manualCategories = Object.entries(CASH_CATEGORIES)
  .filter(([, c]) => c.manual)
  .map(([value, c]) => ({ value, label: `${c.label} · ${c.kind === 'in' ? 'In' : 'Out'}` }));

function AllBranchesOverview({ onPick }) {
  const d = useData('branches', 'registers', 'cash');
  const today = todayKey();
  return (
    <SectionCard title="Today's registers" icon={IconBuildingStore} padding={0}>
      <Table.ScrollContainer minWidth={700}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Branch</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th ta="right">Opening</Table.Th>
              <Table.Th ta="right">In</Table.Th>
              <Table.Th ta="right">Out</Table.Th>
              <Table.Th ta="right">Balance</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {d.branches.filter((b) => b.active).map((b) => {
              const s = registerSummary(d.registers, d.cash, b.id, today);
              return (
                <Table.Tr key={b.id}>
                  <Table.Td fw={500}>{b.name}</Table.Td>
                  <Table.Td>{!s.register ? <Badge color="orange">Not opened</Badge> : s.register.closedAt ? <Badge color="gray">Closed</Badge> : <Badge color="green">Open</Badge>}</Table.Td>
                  <Table.Td ta="right" className="num">{inr(s.opening)}</Table.Td>
                  <Table.Td ta="right" className="num" c="green.7">{inr(s.cashIn)}</Table.Td>
                  <Table.Td ta="right" className="num" c="red.7">{inr(s.cashOut)}</Table.Td>
                  <Table.Td ta="right" className="num" fw={600}>{inr(s.balance)}</Table.Td>
                  <Table.Td ta="right">
                    <Button size="xs" variant="light" onClick={() => onPick(b.id)}>Open</Button>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </SectionCard>
  );
}

export default function Funds() {
  const { user, branchId: scopeBranch, can } = useAuth();
  const d = useData('registers', 'cash', 'users', 'branches');
  const [picked, setPicked] = useState(null);
  const branchId = scopeBranch ?? picked;
  const history = can('history.view');
  const [pickedDay, setDay] = useState(todayKey());
  const day = history ? pickedDay : todayKey(); // past registers are head office only
  const isTodayView = day === todayKey();

  const open = useAction(openRegister, { success: "Today's register is open" });
  const add = useAction(addManualCash, { success: 'Entry added' });
  const close = useAction(closeRegister, { success: (r) => (Math.abs(r.variance) < 0.01 ? 'Register closed — cash matches' : `Register closed with a variance of ${inr(r.variance)}`) });

  const [opening, setOpening] = useState(null);
  const [notes, setNotes] = useState('');
  const [entry, setEntry] = useState({ category: null, amount: '', note: '' });
  const [closing, setClosing] = useState(false);
  const [counted, setCounted] = useState('');

  const s = branchId ? registerSummary(d.registers, d.cash, branchId, day) : null;
  const suggestedOpening = branchId ? lastClosing(d.registers, branchId, todayKey()) : 0;
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const branch = d.branches.find((b) => b.id === branchId);
  const manage = can('funds.manage');

  return (
    <>
      <PageHeader
        title="Funds"
        subtitle={branch ? `${branch.name} branch cash register` : 'Branch cash registers'}
        actions={
          branchId && (
            <Group gap="xs">
              {!scopeBranch && <Button variant="default" onClick={() => setPicked(null)}>All branches</Button>}
              {history && <DatePickerInput value={day} onChange={(v) => setDay(v ?? todayKey())} maxDate={todayKey()} valueFormat="DD MMM YYYY" leftSection={<IconCalendar size={16} />} w={180} />}
            </Group>
          )
        }
      />

      {!branchId ? (
        <Stack gap="lg">
          <Card>
            <BranchSelect label="Choose a branch to manage its register" value={picked} onChange={setPicked} maw={360} />
          </Card>
          <AllBranchesOverview onPick={setPicked} />
        </Stack>
      ) : (
        <Stack gap="lg">
          <SimpleGrid cols={{ base: 2, lg: 4 }}>
            <StatCard label="Opening" value={inr(s.opening)} icon={IconWallet} color="gray" loading={d.loading} />
            <StatCard label="Cash in" value={inr(s.cashIn)} icon={IconArrowDownLeft} color="green" loading={d.loading} />
            <StatCard label="Cash out" value={inr(s.cashOut)} icon={IconArrowUpRight} color="red" loading={d.loading} />
            <StatCard
              label={s.register?.closedAt ? 'Closing (expected)' : 'Available balance'}
              value={inr(s.balance)}
              icon={IconCash}
              loading={d.loading}
              hint={s.register?.closedAt ? `Counted ${inr(s.register.closingCounted)} · variance ${inr(s.register.closingCounted - s.balance)}` : undefined}
            />
          </SimpleGrid>

          {!s.register && isTodayView && (
            <SectionCard title={`Open today's register · ${fmtDate(day)}`} icon={IconLockOpen}>
              {manage ? (
                <Grid align="flex-end">
                  <Grid.Col span={{ base: 12, sm: 4 }}>
                    <NumberInput
                      label="Opening cash"
                      prefix="₹ "
                      min={0}
                      decimalScale={2}
                      value={opening ?? suggestedOpening}
                      onChange={setOpening}
                      description={suggestedOpening ? `Last closing: ${inr(suggestedOpening)}` : 'Count the cash in the locker'}
                    />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 5 }}>
                    <TextInput label="Notes" placeholder="Optional" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, sm: 3 }}>
                    <Button fullWidth leftSection={<IconLockOpen size={16} />} loading={open.loading} onClick={() => open.run(branchId, Number(opening ?? suggestedOpening), notes, user)}>
                      Open register
                    </Button>
                  </Grid.Col>
                </Grid>
              ) : (
                <Text size="sm" c="dimmed">The branch manager needs to open today's register before cash payouts can be made.</Text>
              )}
            </SectionCard>
          )}

          {!s.register && !isTodayView && <Alert color="gray">No register was opened on {fmtDate(day)}.</Alert>}

          {s.register && !s.register.closedAt && isTodayView && manage && (
            <SectionCard
              title="Add entry"
              icon={IconPlus}
              actions={
                <Button size="xs" variant="default" color="red" leftSection={<IconLock size={14} />} onClick={() => { setCounted(''); setClosing(true); }}>
                  Close register
                </Button>
              }
            >
              <Grid align="flex-end">
                <Grid.Col span={{ base: 12, sm: 4 }}>
                  <Select label="Category" placeholder="Select" data={manualCategories} value={entry.category} onChange={(v) => setEntry({ ...entry, category: v })} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 3 }}>
                  <NumberInput label="Amount" prefix="₹ " min={0} decimalScale={2} value={entry.amount} onChange={(v) => setEntry({ ...entry, amount: v })} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 3 }}>
                  <TextInput label="Note" placeholder="What is it for?" value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.currentTarget.value })} />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 2 }}>
                  <Button
                    fullWidth
                    loading={add.loading}
                    disabled={!entry.category || !(Number(entry.amount) > 0) || !entry.note.trim()}
                    onClick={async () => {
                      if (await add.run({ branchId, category: entry.category, amount: Number(entry.amount), note: entry.note }, user)) setEntry({ category: null, amount: '', note: '' });
                    }}
                  >
                    Add
                  </Button>
                </Grid.Col>
              </Grid>
              <Text size="xs" c="dimmed" mt="xs">Payouts, renewals and recoveries are recorded automatically.</Text>
            </SectionCard>
          )}

          {s.register?.closedAt && (
            <Alert color="gray" icon={<IconLock size={18} />}>
              Register closed {fmtDateTime(s.register.closedAt)}. Counted cash {inr(s.register.closingCounted)}.
            </Alert>
          )}

          <SectionCard title={`Entries · ${fmtDate(day)}`} icon={IconReceipt} padding={0}>
            <DataTable
              rows={s.entries}
              pageSize={15}
              minWidth={760}
              empty={<Empty icon={IconReceipt} title="No entries" description={s.register ? 'Nothing recorded yet.' : undefined} />}
              columns={[
                { key: 'time', header: 'Time', render: (e) => fmtTime(e.createdAt) },
                { key: 'category', header: 'Category', render: (e) => <Badge color={e.kind === 'in' ? 'green' : 'red'} variant="light">{CASH_CATEGORIES[e.category]?.label ?? e.category}</Badge> },
                { key: 'ref', header: 'Reference', render: (e) => <Text size="sm" className="mono">{e.ref || '—'}</Text> },
                { key: 'note', header: 'Note', render: (e) => e.note },
                { key: 'by', header: 'By', render: (e) => userById[e.createdBy]?.name ?? '—' },
                { key: 'in', header: 'In', align: 'right', render: (e) => (e.kind === 'in' ? <Text size="sm" c="green.7" className="num">{inr(e.amount)}</Text> : '') },
                { key: 'out', header: 'Out', align: 'right', render: (e) => (e.kind === 'out' ? <Text size="sm" c="red.7" className="num">{inr(e.amount)}</Text> : '') },
              ]}
            />
          </SectionCard>
        </Stack>
      )}

      <Modal opened={closing} onClose={() => setClosing(false)} title="Close today's register">
        {s && (
          <Stack>
            <Text size="sm">
              Expected cash in drawer: <b>{inr(s.balance)}</b>
            </Text>
            <NumberInput label="Counted cash" prefix="₹ " min={0} decimalScale={2} value={counted} onChange={setCounted} data-autofocus />
            {counted !== '' && (
              <Text size="sm" c={Math.abs(Number(counted) - s.balance) < 0.01 ? 'green' : 'red'}>
                Variance: {inr(Number(counted) - s.balance)}
              </Text>
            )}
            <Text size="xs" c="dimmed">After closing, no more cash entries can be made for {dayjs().format('DD MMM')}.</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setClosing(false)}>Cancel</Button>
              <Button color="red" disabled={counted === ''} loading={close.loading} onClick={async () => { if (await close.run(branchId, Number(counted), user)) setClosing(false); }}>
                Close register
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
