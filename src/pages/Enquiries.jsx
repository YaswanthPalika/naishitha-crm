import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  ActionIcon, Alert, Anchor, Badge, Button, Group, NumberInput, Paper, ScrollArea, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, Textarea, Tooltip,
} from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import {
  IconAlarm, IconCalendarEvent, IconCheck, IconCircleCheck, IconFileInvoice, IconInfoCircle, IconMessageQuestion, IconPencil, IconPhone, IconPlus, IconRotate, IconUserPlus,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData, useOrnamentNames } from '../data/hooks';
import { saveWalkIn, updateEnquiry } from '../data/services';
import { isMobile, mobileDigits } from '../lib/validators';
import { useWorkingBranch } from '../components/pickers';
import { inScope } from '../data/selectors';
import { fmtDate, fmtTime, inr, todayKey } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../components/ui';

/** ENQ/NSG01/0007 → "7" (full number in the tooltip), same as estimates. */
const shortNo = (no) => {
  const n = parseInt(String(no ?? '').split('/').at(-1), 10);
  return Number.isFinite(n) ? String(n) : '—';
};

/** How an enquiry ended — picked when closing it. */
const OUTCOMES = ['Sold with us', 'Sold elsewhere', 'Not interested', 'Not reachable', 'Duplicate / wrong entry'];

function FollowUpBadge({ date, status }) {
  if (!date) return <Text size="sm" c="dimmed">—</Text>;
  const today = todayKey();
  if (status === 'open' && date < today) return <Badge color="red">Overdue · {fmtDate(date)}</Badge>;
  if (status === 'open' && date === today) return <Badge color="orange">Today</Badge>;
  return <Text size="sm">{fmtDate(date)}</Text>;
}

/** Log an enquiry straight from this page (phone call, or a walk-in that wasn't logged). */
function NewEnquiryModal({ customers, onClose }) {
  const { user } = useAuth();
  const { branchId, picker, needsPick, setBranch } = useWorkingBranch();
  const save = useAction(saveWalkIn, { success: (c) => `Enquiry logged for ${c.name}` });
  const [v, setV] = useState({ mobile: '', name: '', ornamentType: null, grossWeight: '', pieces: '', note: '', followUpDate: dayjs().add(1, 'day').format('YYYY-MM-DD') });
  const set = (k) => (x) => setV((s) => ({ ...s, [k]: x }));
  const ornamentNames = useOrnamentNames(v.ornamentType);
  const validMobile = isMobile(v.mobile);
  // Same lookup as New walk-in: any customer with this mobile, at any branch.
  const existing = validMobile ? customers.find((c) => c.mobile === v.mobile) : null;
  // Head office: default the branch to the customer's own branch (still changeable).
  const preset = useRef(null);
  useEffect(() => {
    if (needsPick && existing && preset.current !== existing.id) {
      preset.current = existing.id;
      setBranch(existing.branchId);
    }
  }, [needsPick, existing, setBranch]);
  const canSave = branchId && validMobile && (existing || v.name.trim());

  const submit = async () => {
    const details = existing ? { ...existing } : { name: v.name.trim(), mobile: v.mobile, leadSource: 'Walk-in', state: 'Andhra Pradesh' };
    const ok = await save.run(
      {
        branchId,
        customerId: existing?.id ?? null,
        details,
        broughtGold: false,
        intent: 'enquiry',
        intake: { ornamentType: v.ornamentType, grossWeight: v.grossWeight, pieces: v.pieces, walkInType: 'Direct', photos: [] },
        enquiryNote: v.note,
        followUpDate: v.followUpDate,
      },
      user,
    );
    if (ok) onClose();
  };

  return (
    <FormModal title="New enquiry" onClose={onClose} size="lg">
      <Stack>
        {picker}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="Mobile"
            withAsterisk
            placeholder="10-digit mobile"
            inputMode="numeric"
            leftSection={<IconPhone size={16} />}
            value={v.mobile}
            onChange={(e) => set('mobile')(mobileDigits(e.currentTarget.value))}
            error={v.mobile.length === 10 && !validMobile ? 'Not a valid mobile' : null}
            data-autofocus
          />
          {existing ? (
            <Paper withBorder p="xs" radius="md" style={{ alignSelf: 'end' }}>
              <Group gap={6} wrap="nowrap">
                <IconCircleCheck size={16} color="var(--mantine-color-green-6)" />
                <Text size="sm" fw={600} truncate>{existing.name}</Text>
                <Badge size="xs" variant="light">{existing.code}</Badge>
              </Group>
            </Paper>
          ) : (
            <TextInput label="Customer name" withAsterisk={validMobile} placeholder={validMobile ? 'New customer' : 'Enter mobile first'} disabled={!validMobile} value={v.name} onChange={(e) => set('name')(e.currentTarget.value)} />
          )}
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <Select label="Ornament type" placeholder="e.g. Chain" data={ornamentNames} searchable clearable value={v.ornamentType} onChange={set('ornamentType')} />
          <NumberInput label="Gross weight (g)" placeholder="Approx." min={0} decimalScale={3} hideControls value={v.grossWeight} onChange={set('grossWeight')} />
          <NumberInput label="No. of ornaments" min={1} allowDecimal={false} hideControls value={v.pieces} onChange={set('pieces')} />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Textarea label="What did they ask?" placeholder="e.g. Wants today's rate for a 22K chain" autosize minRows={2} value={v.note} onChange={(e) => set('note')(e.currentTarget.value)} />
          <DatePickerInput label="Follow-up date" leftSection={<IconCalendarEvent size={16} />} minDate={dayjs().format('YYYY-MM-DD')} valueFormat="DD MMM YYYY" clearable value={v.followUpDate} onChange={set('followUpDate')} />
        </SimpleGrid>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button leftSection={<IconPlus size={16} />} disabled={!canSave} loading={save.loading} onClick={submit}>Log enquiry</Button>
        </Group>
      </Stack>
    </FormModal>
  );
}

export default function Enquiries() {
  const { user, branchId } = useAuth();
  const navigate = useNavigate();
  const d = useData('enquiries', 'customers', 'branches', 'users', 'estimates');
  const update = useAction(updateEnquiry, { success: 'Enquiry updated' });
  const [filter, setFilter] = useState('open');
  const [editing, setEditing] = useState(null); // enquiry being edited
  const [form, setForm] = useState({});
  const [closing, setClosing] = useState(null); // enquiry being closed
  const [outcome, setOutcome] = useState(null);
  const [adding, setAdding] = useState(false);
  const ornamentNames = useOrnamentNames(form.ornamentType);

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const estById = useMemo(() => Object.fromEntries(d.estimates.map((x) => [x.id, x])), [d.estimates]);

  const today = todayKey();
  const weekEnd = dayjs().add(7, 'day').format('YYYY-MM-DD');
  const scoped = inScope(d.enquiries, branchId);
  const open = scoped.filter((e) => e.status === 'open');
  const due = open.filter((e) => e.followUpDate && e.followUpDate <= today);
  const closed = scoped.filter((e) => e.status === 'closed');
  const won = closed.filter((e) => e.outcome === 'Sold with us').length;
  const rows = filter === 'due' ? due : filter === 'all' ? scoped : scoped.filter((e) => e.status === filter);

  const startEdit = (e) => {
    setEditing(e);
    setForm({ ornamentType: e.intake?.ornamentType ?? null, grossWeight: e.intake?.grossWeight ?? '', pieces: e.intake?.pieces ?? '', note: e.note ?? '', followUpDate: e.followUpDate ?? null });
  };
  const saveEdit = async () => {
    const ok = await update.run(
      editing.id,
      { intake: { ornamentType: form.ornamentType, grossWeight: form.grossWeight, pieces: form.pieces }, note: form.note, followUpDate: form.followUpDate || null },
      user,
    );
    if (ok) setEditing(null);
  };
  const confirmClose = async () => {
    if (await update.run(closing.id, { status: 'closed', outcome }, user)) setClosing(null);
  };
  // Opens the New estimate popup with the planned gold filled in; the estimate links back to this enquiry.
  const makeEstimate = (e) => {
    const q = new URLSearchParams({ customer: e.customerId, branch: e.branchId, enquiry: e.id, from: 'enquiry' });
    if (e.visitId) q.set('visit', e.visitId);
    if (e.intake?.grossWeight) q.set('gross', e.intake.grossWeight);
    if (e.intake?.pieces) q.set('pcs', e.intake.pieces);
    if (e.intake?.ornamentType) q.set('ornament', e.intake.ornamentType);
    navigate(`/estimates?${q}`);
  };
  const set = (k) => (x) => setForm((f) => ({ ...f, [k]: x }));

  return (
    <>
      <PageHeader
        title="Enquiries"
        subtitle="Customers who asked without bringing gold. Call them on the follow-up date, then close the enquiry with how it ended."
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>New enquiry</Button>}
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <StatCard label="Open" value={open.length} icon={IconMessageQuestion} color="blue" loading={d.loading} hint={`${open.filter((e) => e.followUpDate > today && e.followUpDate <= weekEnd).length} to call this week`} />
          <StatCard label="Due / overdue" value={due.length} icon={IconAlarm} color={due.length ? 'orange' : 'gray'} loading={d.loading} hint="Call these today" />
          <StatCard label="With estimate" value={scoped.filter((e) => e.estimateId).length} icon={IconFileInvoice} color="violet" loading={d.loading} hint="Rate already given" />
          <StatCard label="Closed" value={closed.length} icon={IconCircleCheck} color="green" loading={d.loading} hint={closed.length ? `${won} sold with us` : 'None yet'} />
        </SimpleGrid>

        {due.length > 0 && filter !== 'due' && (
          <Alert color="orange" icon={<IconInfoCircle size={18} />} title={`${due.length} follow-up${due.length === 1 ? '' : 's'} due today or overdue`}>
            <Group justify="space-between" gap="xs">
              <Text size="sm">Call these customers, then update the follow-up date or close the enquiry.</Text>
              <Button size="xs" variant="light" color="orange" onClick={() => setFilter('due')}>Show them</Button>
            </Group>
          </Alert>
        )}

        <SectionCard padding={0}>
          <ScrollArea type="never" px="sm" pt="sm">
            <SegmentedControl
              size="xs"
              value={filter}
              onChange={setFilter}
              data={[
                { value: 'open', label: `Open ${open.length}` },
                { value: 'due', label: `Due ${due.length}` },
                { value: 'closed', label: `Closed ${closed.length}` },
                { value: 'all', label: `All ${scoped.length}` },
              ]}
            />
          </ScrollArea>
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={1100}
            initialSort={filter === 'closed' ? { key: 'date', dir: 'desc' } : { key: 'follow', dir: 'asc' }}
            empty={
              <Empty icon={IconMessageQuestion} title="No enquiries here" description="Log one with New enquiry, or from New walk-in → No, only enquiry.">
                <Button size="xs" mt="xs" leftSection={<IconPlus size={14} />} onClick={() => setAdding(true)}>New enquiry</Button>
              </Empty>
            }
            columns={[
              { key: 'no', header: '#', mobile: false, sort: (e) => e.enqNo ?? '', render: (e) => <Tooltip label={e.enqNo ?? 'No number'}><Text size="sm" className="mono" fw={600}>{shortNo(e.enqNo)}</Text></Tooltip> },
              { key: 'date', header: 'Date & time', sort: (e) => e.createdAt, render: (e) => (
                  <>
                    <Text size="sm" fw={500}>{fmtDate(e.createdAt)}</Text>
                    <Text size="xs" c="dimmed">{fmtTime(e.createdAt)}</Text>
                  </>
                ) },
              {
                key: 'customer',
                header: 'Customer',
                mobile: 'title',
                sort: (e) => customerById[e.customerId]?.name,
                render: (e) => (
                  <>
                    <Anchor component={Link} to={`/customers/${e.customerId}`} size="sm" fw={500}>{customerById[e.customerId]?.name}</Anchor>
                    <Anchor href={`tel:${customerById[e.customerId]?.mobile}`} size="xs" c="dimmed" display="block" className="num">{customerById[e.customerId]?.mobile}</Anchor>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!branchId, render: (e) => branchById[e.branchId]?.name },
              {
                key: 'ornament',
                header: 'Ornament',
                render: (e) => e.intake?.ornamentType || e.intake?.pieces
                  ? <Text size="sm">{e.intake.ornamentType ?? 'Gold'}{e.intake.pieces ? <Text span c="dimmed" size="sm"> · {e.intake.pieces} pc{e.intake.pieces === 1 ? '' : 's'}</Text> : null}</Text>
                  : <Text size="sm" c="dimmed">—</Text>,
              },
              { key: 'gross', header: 'Gross (g)', align: 'right', sort: (e) => Number(e.intake?.grossWeight) || 0, render: (e) => (e.intake?.grossWeight ? <Text size="sm" className="num">~{e.intake.grossWeight}</Text> : <Text size="sm" c="dimmed">—</Text>) },
              { key: 'note', header: 'Note', render: (e) => <Text size="sm" lineClamp={2} maw={260} c={e.note ? undefined : 'dimmed'}>{e.note || '—'}</Text> },
              {
                key: 'estimate',
                header: 'Estimate',
                render: (e) => {
                  const est = estById[e.estimateId];
                  if (est) return (
                    <Tooltip label={`${est.estNo} · open to print`}>
                      <Anchor href={`/print/estimate/${est.id}`} target="_blank" size="sm" className="num">#{parseInt(est.estNo.split('/').at(-1), 10)} · {inr(est.total)}</Anchor>
                    </Tooltip>
                  );
                  return e.status === 'open'
                    ? <Button size="compact-xs" variant="light" leftSection={<IconFileInvoice size={12} />} onClick={() => makeEstimate(e)}>Give rate</Button>
                    : <Text size="sm" c="dimmed">—</Text>;
                },
              },
              { key: 'follow', header: 'Follow-up', sort: (e) => (e.status === 'open' ? e.followUpDate ?? '9999' : 'zzzz'), render: (e) => <FollowUpBadge date={e.followUpDate} status={e.status} /> },
              { key: 'by', header: 'Logged by', render: (e) => userById[e.createdBy]?.name ?? '—' },
              {
                key: 'status',
                header: 'Status',
                mobile: 'badge',
                render: (e) => e.status === 'open'
                  ? <Badge color="blue">Open</Badge>
                  : (
                    <Tooltip label={`Closed ${e.closedAt ? `${fmtDate(e.closedAt)} ` : ''}${userById[e.closedBy] ? `by ${userById[e.closedBy].name}` : ''}`} disabled={!e.closedAt}>
                      <Badge color={e.outcome === 'Sold with us' ? 'green' : 'gray'} variant="light">{e.outcome ?? 'Closed'}</Badge>
                    </Tooltip>
                  ),
              },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (e) => (
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    {e.status === 'open' ? (
                      <>
                        <Tooltip label="Edit enquiry / follow-up">
                          <ActionIcon variant="default" aria-label="Edit" onClick={() => startEdit(e)}>
                            <IconPencil size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label="Customer is here with gold — start walk-in">
                          <ActionIcon variant="default" aria-label="Start walk-in" onClick={() => navigate(`/walk-in?mobile=${customerById[e.customerId]?.mobile}&branch=${e.branchId}`)}>
                            <IconUserPlus size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label="Close enquiry">
                          <ActionIcon variant="light" color="green" aria-label="Close" onClick={() => { setClosing(e); setOutcome(null); }}>
                            <IconCheck size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </>
                    ) : (
                      <Tooltip label="Reopen">
                        <ActionIcon variant="default" aria-label="Reopen" onClick={() => update.run(e.id, { status: 'open' }, user)}>
                          <IconRotate size={16} />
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

      {adding && <NewEnquiryModal customers={d.customers} onClose={() => setAdding(false)} />}

      <FormModal opened={!!editing} onClose={() => setEditing(null)} title={editing ? `Edit enquiry · ${customerById[editing.customerId]?.name ?? ''}` : 'Edit enquiry'} size="lg">
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Select label="Ornament type" placeholder="e.g. Chain" data={ornamentNames} searchable clearable value={form.ornamentType ?? null} onChange={set('ornamentType')} />
            <NumberInput label="Gross weight (g)" placeholder="Approx." min={0} decimalScale={3} hideControls value={form.grossWeight ?? ''} onChange={set('grossWeight')} />
            <NumberInput label="No. of ornaments" min={1} allowDecimal={false} hideControls value={form.pieces ?? ''} onChange={set('pieces')} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Textarea label="Note" autosize minRows={2} value={form.note ?? ''} onChange={(e) => set('note')(e.currentTarget.value)} />
            <DatePickerInput label="Follow-up date" leftSection={<IconCalendarEvent size={16} />} minDate={today} valueFormat="DD MMM YYYY" clearable value={form.followUpDate ?? null} onChange={set('followUpDate')} />
          </SimpleGrid>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setEditing(null)}>Cancel</Button>
            <Button loading={update.loading} onClick={saveEdit}>Save changes</Button>
          </Group>
        </Stack>
      </FormModal>

      <FormModal opened={!!closing} onClose={() => setClosing(null)} title="Close enquiry" size="sm">
        <Stack>
          <Text size="sm" c="dimmed">{closing ? customerById[closing.customerId]?.name : ''} — how did it end?</Text>
          <Select label="Outcome" withAsterisk data={OUTCOMES} value={outcome} onChange={setOutcome} placeholder="Pick one" />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setClosing(null)}>Cancel</Button>
            <Button color="green" leftSection={<IconCheck size={16} />} disabled={!outcome} loading={update.loading} onClick={confirmClose}>Close enquiry</Button>
          </Group>
        </Stack>
      </FormModal>
    </>
  );
}
