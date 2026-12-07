import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Alert, Anchor, Badge, Button, Card, Group, NumberInput, Paper, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, ThemeIcon } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import {
  IconArrowDownLeft, IconArrowUpRight, IconBuildingStore, IconCalendar, IconCash, IconCircleCheck, IconLock, IconLockOpen, IconPlus, IconReceipt, IconWallet,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { addManualCash, closeRegister, openRegister, updateOpening } from '../data/services';
import { hiddenBillNos, lastClosing, registerView } from '../data/selectors';
import { fmtDate, fmtTime, inr, todayKey } from '../lib/format';
import { CASH_CATEGORIES } from '../config';
import { BranchSelect } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../components/ui';

const manualCategories = (kind) =>
  Object.entries(CASH_CATEGORIES)
    .filter(([, c]) => c.manual && c.kind === kind)
    .map(([value, c]) => ({ value, label: c.label.replace(/ \((in|out)\)$/, '') }));

const dayLabel = (day) => (day === todayKey() ? `Today, ${dayjs(day).format('DD MMM')}` : fmtDate(day));

const viewSummary = registerView;

const regBadge = (reg) => (!reg ? <Badge color="orange" variant="light">Not opened</Badge> : reg.closedAt ? <Badge color="gray" variant="light">Closed</Badge> : <Badge color="green" variant="light">Open</Badge>);

function AllBranchesOverview({ d, day, hiddenBills, onPick }) {
  const isTodayView = day === todayKey();
  const userById = Object.fromEntries(d.users.map((u) => [u.id, u]));
  const rows = d.branches.filter((b) => b.active).map((b) => ({ ...b, s: viewSummary(d.registers, d.cash, b.id, day, hiddenBills) }));
  const sum = (k) => rows.reduce((t, b) => t + b.s[k], 0);
  const openCount = rows.filter((b) => b.s.register && !b.s.register.closedAt).length;
  const notOpened = rows.filter((b) => !b.s.register).length;
  return (
    <Stack gap="lg">
      <SimpleGrid cols={{ base: 2, lg: 4 }}>
        <StatCard
          label={isTodayView ? 'Registers open' : 'Registers used'}
          value={`${rows.filter((b) => b.s.register).length} / ${rows.length}`}
          icon={IconBuildingStore}
          color={isTodayView && notOpened ? 'orange' : 'gray'}
          loading={d.loading}
          hint={isTodayView ? (notOpened ? `${notOpened} not opened yet · ${openCount} open now` : `${openCount} open now`) : `On ${fmtDate(day)}`}
        />
        <StatCard label="Cash in" value={inr(sum('cashIn'))} icon={IconArrowDownLeft} color="green" loading={d.loading} hint="All branches" />
        <StatCard label="Cash out" value={inr(sum('cashOut'))} icon={IconArrowUpRight} color="red" loading={d.loading} hint="All branches" />
        <StatCard label={isTodayView ? 'Cash in drawers' : 'Closing balance'} value={inr(sum('balance'))} icon={IconCash} loading={d.loading} hint="Opening + in − out" />
      </SimpleGrid>
      <SectionCard title={`Branch registers · ${dayLabel(day)}`} icon={IconBuildingStore} padding={0}>
        <DataTable
          loading={d.loading}
          rows={rows}
          minWidth={820}
          onRowClick={(b) => onPick(b.id)}
          columns={[
            { key: 'name', header: 'Branch', mobile: 'title', sort: (b) => b.name, render: (b) => <Text fw={500} size="sm">{b.name}</Text> },
            { key: 'status', header: 'Status', mobile: 'badge', render: (b) => regBadge(b.s.register) },
            {
              key: 'who',
              header: 'Opened / closed',
              render: (b) => (b.s.register ? (
                <>
                  <Text size="xs">Opened {fmtTime(b.s.register.openedAt)} · {userById[b.s.register.openedBy]?.name ?? '—'}</Text>
                  {b.s.register.closedAt && <Text size="xs" c="dimmed">Closed {fmtTime(b.s.register.closedAt)} · {userById[b.s.register.closedBy]?.name ?? '—'}</Text>}
                </>
              ) : <Text size="xs" c="dimmed">—</Text>),
            },
            { key: 'opening', header: 'Opening', align: 'right', render: (b) => <span className="num">{inr(b.s.opening)}</span> },
            { key: 'in', header: 'In', align: 'right', sort: (b) => b.s.cashIn, render: (b) => <Text span size="sm" c="green.7" className="num">{inr(b.s.cashIn)}</Text> },
            { key: 'out', header: 'Out', align: 'right', sort: (b) => b.s.cashOut, render: (b) => <Text span size="sm" c="red.7" className="num">{inr(b.s.cashOut)}</Text> },
            { key: 'balance', header: 'Balance', align: 'right', sort: (b) => b.s.balance, render: (b) => <Text span size="sm" fw={600} className="num">{inr(b.s.balance)}</Text> },
            {
              key: 'variance',
              header: 'Count',
              align: 'right',
              render: (b) => {
                const r = b.s.register;
                if (!r?.closedAt) return <Text size="xs" c="dimmed">—</Text>;
                const v = (r.closingCounted ?? 0) - b.s.balance;
                return Math.abs(v) < 0.01 ? <Badge color="green" variant="light">Matches</Badge> : <Badge color="red" variant="light">{v < 0 ? 'Short' : 'Excess'} {inr(Math.abs(v))}</Badge>;
              },
            },
            { key: 'go', header: '', align: 'right', mobile: 'footer', render: (b) => <Button size="xs" variant="light" onClick={(e) => { e.stopPropagation(); onPick(b.id); }}>{isTodayView ? 'Manage' : 'View'}</Button> },
          ]}
        />
      </SectionCard>
    </Stack>
  );
}

/** The one card that says where the register stands and what to do next. */
function RegisterStatus({ s, day, isTodayView, manage, suggestedOpening, onOpen, onAdd, onClose, onEditOpening, branchName }) {
  const reg = s.register;
  if (!reg) {
    if (!isTodayView) return <Alert color="gray">No register was opened on {fmtDate(day)}.</Alert>;
    return (
      <Paper withBorder p="lg" radius="md" style={{ borderColor: 'var(--mantine-color-orange-4)', background: 'var(--mantine-color-orange-light)' }}>
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap" align="flex-start">
            <ThemeIcon size={44} radius="md" color="orange" variant="light"><IconLockOpen size={24} /></ThemeIcon>
            <div>
              <Text fw={700}>Today's register is not open yet{branchName ? ` · ${branchName}` : ''}</Text>
              <Text size="sm" c="dimmed">
                {manage
                  ? 'Count the cash in the locker and open the register. Cash payouts are blocked until it is open.'
                  : 'The branch manager needs to open it before any cash payout.'}
              </Text>
              {manage && suggestedOpening > 0 && <Text size="sm" mt={4}>Last closing cash: <b className="num">{inr(suggestedOpening)}</b></Text>}
            </div>
          </Group>
          {manage && <Button size="md" leftSection={<IconLockOpen size={18} />} onClick={onOpen}>Open register</Button>}
        </Group>
      </Paper>
    );
  }

  if (reg.closedAt) {
    const variance = (reg.closingCounted ?? 0) - s.balance;
    const matches = Math.abs(variance) < 0.01;
    return (
      <Paper withBorder p="lg" radius="md">
        <Group justify="space-between" align="center" gap="md">
          <Group gap="md" wrap="nowrap">
            <ThemeIcon size={44} radius="md" color="gray" variant="light"><IconLock size={24} /></ThemeIcon>
            <div>
              <Text fw={700}>Register closed at {fmtTime(reg.closedAt)}</Text>
              <Text size="sm" c="dimmed">No more cash entries can be made for {dayLabel(day)}.</Text>
            </div>
          </Group>
          <Group gap="lg">
            <div>
              <Text size="xs" c="dimmed">Expected</Text>
              <Text fw={600} className="num">{inr(s.balance)}</Text>
            </div>
            <div>
              <Text size="xs" c="dimmed">Counted</Text>
              <Text fw={600} className="num">{inr(reg.closingCounted)}</Text>
            </div>
            <Badge size="lg" color={matches ? 'green' : 'red'} variant="light">
              {matches ? 'Cash matches' : `${variance < 0 ? 'Short' : 'Excess'} ${inr(Math.abs(variance))}`}
            </Badge>
          </Group>
        </Group>
      </Paper>
    );
  }

  return (
    <Paper withBorder p="lg" radius="md" style={{ borderColor: 'var(--mantine-color-green-4)' }}>
      <Group justify="space-between" align="center" gap="md">
        <Group gap="md" wrap="nowrap">
          <ThemeIcon size={44} radius="md" color="green" variant="light"><IconCash size={24} /></ThemeIcon>
          <div>
            <Group gap={8}>
              <Text fw={700}>Register is open</Text>
              <Badge color="green" variant="light">Since {fmtTime(reg.openedAt)}</Badge>
            </Group>
            <Text size="xs" c="dimmed" mt={2}>
              Opened with <b className="num">{inr(s.opening)}</b>
              {manage && isTodayView && (
                <Anchor component="button" type="button" size="xs" ml={6} onClick={onEditOpening}>Edit</Anchor>
              )}
            </Text>
            <Text size="sm" c="dimmed">Cash that should be in the drawer now</Text>
            <Text fz={26} fw={800} className="num">{inr(s.balance)}</Text>
          </div>
        </Group>
        {manage && isTodayView && (
          <Group gap="xs">
            <Button leftSection={<IconPlus size={16} />} onClick={onAdd}>Add cash entry</Button>
            <Button variant="default" leftSection={<IconLock size={16} />} onClick={onClose}>Close for the day</Button>
          </Group>
        )}
      </Group>
    </Paper>
  );
}

export default function Funds() {
  const { user, branchId: scopeBranch, can, gstOnly } = useAuth();
  const d = useData('registers', 'cash', 'users', 'branches', 'transactions');
  // Bill numbers the GST-only admin may not see (their payouts are hidden from the register view).
  const hiddenBills = useMemo(() => hiddenBillNos(d.transactions, gstOnly), [gstOnly, d.transactions]);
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
  const [entry, setEntry] = useState({ kind: 'out', category: null, amount: '', note: '' });
  const [closing, setClosing] = useState(false);
  const [openingModal, setOpeningModal] = useState(false); // false | 'open' | 'edit'
  const [entryModal, setEntryModal] = useState(false);
  const [counted, setCounted] = useState('');
  const [show, setShow] = useState('all');

  const s = branchId ? viewSummary(d.registers, d.cash, branchId, day, hiddenBills) : null;
  // Today's opening = last closing count (in this user's view of the books); it can be edited.
  const todayS = branchId ? (isTodayView ? s : viewSummary(d.registers, d.cash, branchId, todayKey(), hiddenBills)) : null;
  const suggestedOpening = branchId ? lastClosing(d.registers, branchId, todayKey()) + (todayS?.hiddenBefore ?? 0) : 0;
  const editOpening = useAction(updateOpening, { success: 'Opening cash updated' });
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const branch = d.branches.find((b) => b.id === branchId);
  const manage = can('funds.manage');

  // Balance after each entry, worked out oldest first (the list itself shows newest first).
  const rows = useMemo(() => {
    if (!s) return [];
    let bal = s.opening;
    const after = {};
    [...s.entries].reverse().forEach((e) => {
      bal += e.kind === 'in' ? e.amount : -e.amount;
      after[e.id] = bal;
    });
    return s.entries.filter((e) => show === 'all' || e.kind === show).map((e) => ({ ...e, after: after[e.id] }));
  }, [s, show]);

  const startOpen = () => { setOpening(null); setNotes(''); setOpeningModal('open'); };
  const startEditOpening = () => { setOpening(s.opening); setOpeningModal('edit'); };
  const startEntry = () => { setEntry({ kind: 'out', category: null, amount: '', note: '' }); setEntryModal(true); };
  const startClose = () => { setCounted(''); setClosing(true); };
  const countIn = s?.entries.filter((e) => e.kind === 'in').length ?? 0;
  const countOut = s?.entries.filter((e) => e.kind === 'out').length ?? 0;

  return (
    <>
      <PageHeader
        title="Funds"
        subtitle={branch ? `${branch.name} branch · cash register for ${dayLabel(day)}` : `Every branch's cash register for ${dayLabel(day)}. Pick a branch to open, add entries or close it.`}
        actions={
          (history || (branchId && !scopeBranch)) && (
            <Group gap="xs" wrap="wrap">
              {branchId && !scopeBranch && <Button variant="default" leftSection={<IconBuildingStore size={16} />} onClick={() => setPicked(null)}>All branches</Button>}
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
          <AllBranchesOverview d={d} day={day} hiddenBills={hiddenBills} onPick={setPicked} />
        </Stack>
      ) : (
        <Stack gap="lg">
          <RegisterStatus
            s={s}
            day={day}
            isTodayView={isTodayView}
            manage={manage}
            suggestedOpening={suggestedOpening}
            onEditOpening={startEditOpening}
            onOpen={startOpen}
            onAdd={startEntry}
            onClose={startClose}
            branchName={!scopeBranch ? branch?.name : null}
          />

          <SimpleGrid cols={{ base: 2, lg: 4 }}>
            <StatCard label="Opening cash" value={inr(s.opening)} icon={IconWallet} color="gray" loading={d.loading} hint="In the locker at the start" />
            <StatCard label="Cash in" value={inr(s.cashIn)} icon={IconArrowDownLeft} color="green" loading={d.loading} hint={`${countIn} entr${countIn === 1 ? 'y' : 'ies'} received`} />
            <StatCard label="Cash out" value={inr(s.cashOut)} icon={IconArrowUpRight} color="red" loading={d.loading} hint={`${countOut} entr${countOut === 1 ? 'y' : 'ies'} paid out`} />
            <StatCard label="Balance" value={inr(s.balance)} icon={IconCash} loading={d.loading} hint="Opening + in − out" />
          </SimpleGrid>

          <SectionCard
            title={`Cash entries · ${dayLabel(day)}`}
            icon={IconReceipt}
            padding={0}
            actions={
              <SegmentedControl
                size="xs"
                value={show}
                onChange={setShow}
                data={[
                  { value: 'all', label: `All ${s.entries.length}` },
                  { value: 'in', label: `In ${countIn}` },
                  { value: 'out', label: `Out ${countOut}` },
                ]}
              />
            }
          >
            <DataTable
              rows={rows}
              pageSize={15}
              minWidth={760}
              empty={<Empty icon={IconReceipt} title="No cash entries" description={s.register ? 'Payouts, renewals, recoveries and your manual entries will appear here.' : undefined} />}
              columns={[
                {
                  key: 'what',
                  header: 'Entry',
                  mobile: 'title',
                  render: (e) => (
                    <div>
                      <Text size="sm" fw={600}>{CASH_CATEGORIES[e.category]?.label ?? e.category}</Text>
                      <Text size="xs" c="dimmed">{[e.note, e.ref].filter(Boolean).join(' · ') || '—'}</Text>
                    </div>
                  ),
                },
                { key: 'time', header: 'Time', render: (e) => fmtTime(e.createdAt) },
                { key: 'by', header: 'By', render: (e) => userById[e.createdBy]?.name ?? '—' },
                {
                  key: 'amount',
                  header: 'Amount',
                  align: 'right',
                  mobile: 'badge',
                  render: (e) => (
                    <Text size="sm" fw={700} c={e.kind === 'in' ? 'green.7' : 'red.7'} className="num">
                      {e.kind === 'in' ? '+ ' : '− '}{inr(e.amount)}
                    </Text>
                  ),
                },
                { key: 'after', header: 'Balance after', align: 'right', render: (e) => <Text size="sm" c="dimmed" className="num">{inr(e.after)}</Text> },
              ]}
            />
          </SectionCard>
        </Stack>
      )}

      <FormModal opened={!!openingModal} onClose={() => setOpeningModal(false)} title={`${openingModal === 'edit' ? "Edit today's opening" : "Open today's register"}${branch ? ` · ${branch.name}` : ''}`} size="md">
        <Stack>
          <Text size="sm" c="dimmed">
            {suggestedOpening
              ? "Yesterday's closing cash is today's opening. Change it only if the cash in the locker is different."
              : 'Count the cash in the locker before the first customer. This is the day\'s starting balance.'}
          </Text>
          <NumberInput
            label="Opening cash"
            prefix="₹ "
            min={0}
            decimalScale={2}
            thousandSeparator=","
            value={opening ?? suggestedOpening}
            onChange={setOpening}
            description={suggestedOpening ? `Yesterday's closing: ${inr(suggestedOpening)}` : 'Count the cash in the locker'}
            data-autofocus
          />
          {openingModal === 'open' && <TextInput label="Notes" placeholder="Optional" value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setOpeningModal(false)}>Cancel</Button>
            {openingModal === 'edit' ? (
              <Button
                loading={editOpening.loading}
                disabled={opening === '' || opening == null}
                onClick={async () => {
                  if (await editOpening.run(branchId, Number(opening) - (s?.hiddenBefore ?? 0), user)) setOpeningModal(false);
                }}
              >
                Save opening
              </Button>
            ) : (
              <Button
                leftSection={<IconLockOpen size={16} />}
                loading={open.loading}
                onClick={async () => {
                  if (await open.run(branchId, Number(opening ?? suggestedOpening) - (todayS?.hiddenBefore ?? 0), notes, user)) setOpeningModal(false);
                }}
              >
                Open register
              </Button>
            )}
          </Group>
        </Stack>
      </FormModal>

      <FormModal opened={entryModal} onClose={() => setEntryModal(false)} title={`Add cash entry${branch ? ` · ${branch.name}` : ''}`} size="md">
        <Stack>
          <SegmentedControl
            fullWidth
            value={entry.kind}
            onChange={(kind) => setEntry({ ...entry, kind, category: null })}
            color={entry.kind === 'in' ? 'green' : 'red'}
            data={[
              { value: 'in', label: 'Money in' },
              { value: 'out', label: 'Money out' },
            ]}
          />
          <Select
            label={entry.kind === 'in' ? 'Where did the money come from?' : 'What was the money for?'}
            placeholder="Select"
            data={manualCategories(entry.kind)}
            value={entry.category}
            onChange={(v) => setEntry({ ...entry, category: v })}
            withAsterisk
            comboboxProps={{ withinPortal: true }}
          />
          <NumberInput label="Amount" prefix="₹ " min={0} decimalScale={2} thousandSeparator="," value={entry.amount} onChange={(v) => setEntry({ ...entry, amount: v })} withAsterisk />
          <TextInput label="Note" placeholder={entry.kind === 'in' ? 'e.g. Top-up sent by head office' : 'e.g. Tea and stationery'} value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.currentTarget.value })} withAsterisk />
          {s && Number(entry.amount) > 0 && (
            <Text size="sm">
              Balance after this entry:{' '}
              <b className="num">{inr(s.balance + (entry.kind === 'in' ? 1 : -1) * Number(entry.amount))}</b>
            </Text>
          )}
          <Text size="xs" c="dimmed">Gold payouts, renewals and recovery payments are added automatically — don't enter them here.</Text>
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

      <FormModal opened={closing} onClose={() => setClosing(false)} title={`Close today's register${branch ? ` · ${branch.name}` : ''}`} size="md">
        {s && (
          <Stack>
            <Text size="sm" c="dimmed">Count all the cash in the drawer and enter the total. Any difference is recorded as a variance.</Text>
            <Paper withBorder p="sm" radius="md">
              <Group justify="space-between">
                <Text size="sm">Expected cash in drawer</Text>
                <Text fw={700} className="num">{inr(s.balance)}</Text>
              </Group>
            </Paper>
            <NumberInput label="Counted cash" prefix="₹ " min={0} decimalScale={2} thousandSeparator="," value={counted} onChange={setCounted} data-autofocus withAsterisk />
            {counted !== '' && (
              Math.abs(Number(counted) - s.balance) < 0.01 ? (
                <Alert color="green" icon={<IconCircleCheck size={18} />} p="xs">Cash matches.</Alert>
              ) : (
                <Alert color="red" p="xs">
                  {Number(counted) < s.balance ? 'Short' : 'Excess'} by <b>{inr(Math.abs(Number(counted) - s.balance))}</b>
                </Alert>
              )
            )}
            <Text size="xs" c="dimmed">After closing, no more cash entries can be made for {dayjs().format('DD MMM')}.</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setClosing(false)}>Cancel</Button>
              <Button color="red" disabled={counted === ''} loading={close.loading} onClick={async () => { if (await close.run(branchId, Number(counted) - s.hiddenNet, user)) setClosing(false); }}>
                Close register
              </Button>
            </Group>
          </Stack>
        )}
      </FormModal>
    </>
  );
}
