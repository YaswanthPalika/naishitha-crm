import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Badge, Button, Card, Group, NumberInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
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
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../components/ui';

const manualCategories = Object.entries(CASH_CATEGORIES)
  .filter(([, c]) => c.manual)
  .map(([value, c]) => ({ value, label: `${c.label} · ${c.kind === 'in' ? 'In' : 'Out'}` }));

function AllBranchesOverview({ onPick }) {
  const d = useData('branches', 'registers', 'cash');
  const today = todayKey();
  return (
    <SectionCard title="Today's registers" icon={IconBuildingStore} padding={0}>
      <DataTable
        loading={d.loading}
        rows={d.branches.filter((b) => b.active).map((b) => ({ ...b, s: registerSummary(d.registers, d.cash, b.id, today) }))}
        minWidth={700}
        onRowClick={(b) => onPick(b.id)}
        columns={[
          { key: 'name', header: 'Branch', mobile: 'title', render: (b) => <Text fw={500} size="sm">{b.name}</Text> },
          {
            key: 'status',
            header: 'Status',
            mobile: 'badge',
            render: (b) => (!b.s.register ? <Badge color="orange">Not opened</Badge> : b.s.register.closedAt ? <Badge color="gray">Closed</Badge> : <Badge color="green">Open</Badge>),
          },
          { key: 'opening', header: 'Opening', align: 'right', render: (b) => <span className="num">{inr(b.s.opening)}</span> },
          { key: 'in', header: 'In', align: 'right', render: (b) => <Text span size="sm" c="green.7" className="num">{inr(b.s.cashIn)}</Text> },
          { key: 'out', header: 'Out', align: 'right', render: (b) => <Text span size="sm" c="red.7" className="num">{inr(b.s.cashOut)}</Text> },
          { key: 'balance', header: 'Balance', align: 'right', render: (b) => <Text span size="sm" fw={600} className="num">{inr(b.s.balance)}</Text> },
          { key: 'go', header: '', align: 'right', render: (b) => <Button size="xs" variant="light" onClick={(e) => { e.stopPropagation(); onPick(b.id); }}>Manage</Button> },
        ]}
      />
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
  const [openingModal, setOpeningModal] = useState(false);
  const [entryModal, setEntryModal] = useState(false);
  const [counted, setCounted] = useState('');

  const s = branchId ? registerSummary(d.registers, d.cash, branchId, day) : null;
  const suggestedOpening = branchId ? lastClosing(d.registers, branchId, todayKey()) : 0;
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const branch = d.branches.find((b) => b.id === branchId);
  const manage = can('funds.manage');
  const registerOpen = !!s?.register && !s.register.closedAt && isTodayView;

  return (
    <>
      <PageHeader
        title="Funds"
        subtitle={branch ? `${branch.name} branch cash register` : 'Branch cash registers'}
        actions={
          branchId && (
            <Group gap="xs" wrap="wrap">
              {manage && !s.register && isTodayView && (
                <Button leftSection={<IconLockOpen size={16} />} onClick={() => { setOpening(null); setNotes(''); setOpeningModal(true); }}>
                  Open register
                </Button>
              )}
              {manage && registerOpen && (
                <>
                  <Button leftSection={<IconPlus size={16} />} onClick={() => { setEntry({ category: null, amount: '', note: '' }); setEntryModal(true); }}>
                    Add entry
                  </Button>
                  <Button variant="default" color="red" leftSection={<IconLock size={16} />} onClick={() => { setCounted(''); setClosing(true); }}>
                    Close register
                  </Button>
                </>
              )}
              {!scopeBranch && <Button variant="default" onClick={() => setPicked(null)}>All branches</Button>}
              {history && <DatePickerInput value={day} onChange={(v) => setDay(v ?? todayKey())} maxDate={todayKey()} valueFormat="DD MMM YYYY" leftSection={<IconCalendar size={16} />} w={170} aria-label="Day" />}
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
            <Alert color="orange" icon={<IconLockOpen size={18} />} title={`Today's register is not open · ${fmtDate(day)}`}>
              {manage ? (
                <Group justify="space-between" gap="sm">
                  <Text size="sm">Open it with the cash in the locker before any cash payout.</Text>
                  <Button size="xs" leftSection={<IconLockOpen size={14} />} onClick={() => { setOpening(null); setNotes(''); setOpeningModal(true); }}>
                    Open register
                  </Button>
                </Group>
              ) : (
                <Text size="sm">The branch manager needs to open today's register before cash payouts can be made.</Text>
              )}
            </Alert>
          )}

          {!s.register && !isTodayView && <Alert color="gray">No register was opened on {fmtDate(day)}.</Alert>}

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
                { key: 'category', header: 'Category', mobile: 'title', render: (e) => <Badge color={e.kind === 'in' ? 'green' : 'red'} variant="light">{CASH_CATEGORIES[e.category]?.label ?? e.category}</Badge> },
                { key: 'time', header: 'Time', render: (e) => fmtTime(e.createdAt) },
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

      <FormModal opened={openingModal} onClose={() => setOpeningModal(false)} title={`Open today's register${branch ? ` · ${branch.name}` : ''}`} size="md">
        <Stack>
          <NumberInput
            label="Opening cash"
            prefix="₹ "
            min={0}
            decimalScale={2}
            value={opening ?? suggestedOpening}
            onChange={setOpening}
            description={suggestedOpening ? `Last closing: ${inr(suggestedOpening)}` : 'Count the cash in the locker'}
            data-autofocus
          />
          <TextInput label="Notes" placeholder="Optional" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpeningModal(false)}>Cancel</Button>
            <Button
              leftSection={<IconLockOpen size={16} />}
              loading={open.loading}
              onClick={async () => {
                if (await open.run(branchId, Number(opening ?? suggestedOpening), notes, user)) setOpeningModal(false);
              }}
            >
              Open register
            </Button>
          </Group>
        </Stack>
      </FormModal>

      <FormModal opened={entryModal} onClose={() => setEntryModal(false)} title="Add cash entry" size="md">
        <Stack>
          <Select label="Category" placeholder="Select" data={manualCategories} value={entry.category} onChange={(v) => setEntry({ ...entry, category: v })} withAsterisk comboboxProps={{ withinPortal: true }} />
          <NumberInput label="Amount" prefix="₹ " min={0} decimalScale={2} value={entry.amount} onChange={(v) => setEntry({ ...entry, amount: v })} withAsterisk />
          <TextInput label="Note" placeholder="What is it for?" value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.currentTarget.value })} withAsterisk />
          <Text size="xs" c="dimmed">Payouts, renewals and recoveries are recorded automatically.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEntryModal(false)}>Cancel</Button>
            <Button
              loading={add.loading}
              disabled={!entry.category || !(Number(entry.amount) > 0) || !entry.note.trim()}
              onClick={async () => {
                if (await add.run({ branchId, category: entry.category, amount: Number(entry.amount), note: entry.note }, user)) setEntryModal(false);
              }}
            >
              Add entry
            </Button>
          </Group>
        </Stack>
      </FormModal>

      <FormModal opened={closing} onClose={() => setClosing(false)} title="Close today's register" size="md">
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
      </FormModal>
    </>
  );
}
