import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { ActionIcon, Badge, Button, Card, Chip, Group, Select, SimpleGrid, Stack, Text, TextInput, Textarea, Tooltip } from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { IconCalendarEvent, IconChartPie, IconEdit, IconFilter, IconPhoneCall, IconPlus, IconSearch, IconUserPlus, IconUsers } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { logLeadCall, saveLead } from '../data/services';
import { inScope } from '../data/selectors';
import { fmtDateTime, fromNow } from '../lib/format';
import { isMobile, mobileDigits } from '../lib/validators';
import { LEAD_SOURCES, LEAD_STATUSES, leadStatus } from '../config';
import { BranchSelect } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../components/ui';

function LeadModal({ lead, onClose }) {
  const { user, branchId: scopeBranch } = useAuth();
  const { users } = useData('users');
  const save = useAction(saveLead, { success: lead?.id ? 'Lead updated' : 'Lead added' });
  const form = useForm({
    initialValues: {
      branchId: lead?.branchId ?? scopeBranch ?? null,
      name: lead?.name ?? '',
      mobile: lead?.mobile ?? '',
      source: lead?.source ?? null,
      status: lead?.status ?? 'new',
      assignedTo: lead?.assignedTo ?? null,
      appointmentAt: lead?.appointmentAt ? dayjs(lead.appointmentAt).format('YYYY-MM-DD HH:mm:ss') : null,
      notes: lead?.notes ?? '',
    },
    validate: {
      branchId: (v) => (v ? null : 'Select a branch'),
      name: (v) => (v.trim() ? null : 'Required'),
      mobile: (v) => (isMobile(v) ? null : 'Enter a valid 10-digit mobile'),
      source: (v) => (v ? null : 'Required'),
      appointmentAt: (v, a) => (a.status === 'appointment' && !v ? 'Pick date and time' : null),
    },
  });
  const staff = users.filter((u) => u.active && u.branchId === form.values.branchId).map((u) => ({ value: u.id, label: u.name }));

  return (
    <FormModal onClose={onClose} title={lead?.id ? 'Edit lead' : 'Add lead'}>
      <form
        onSubmit={form.onSubmit(async (v) => {
          const ok = await save.run(lead?.id ?? null, { ...v, appointmentAt: v.appointmentAt ? dayjs(v.appointmentAt).toISOString() : null }, user);
          if (ok) onClose();
        })}
      >
        <Stack>
          {!scopeBranch && <BranchSelect {...form.getInputProps('branchId')} onChange={(b) => form.setValues({ branchId: b, assignedTo: null })} withAsterisk />}
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Name" withAsterisk {...form.getInputProps('name')} />
            <TextInput label="Mobile" withAsterisk inputMode="numeric" {...form.getInputProps('mobile')} onChange={(e) => form.setFieldValue('mobile', mobileDigits(e.currentTarget.value))} />
            <Select label="Source" withAsterisk data={LEAD_SOURCES} searchable {...form.getInputProps('source')} />
            <Select label="Status" data={LEAD_STATUSES.map(({ value, label }) => ({ value, label }))} {...form.getInputProps('status')} />
            <Select label="Assigned to" placeholder="Unassigned" data={staff} clearable allowDeselect {...form.getInputProps('assignedTo')} />
            <DateTimePicker
              label="Appointment"
              placeholder="Pick date and time"
              withAsterisk={form.values.status === 'appointment'}
              valueFormat="DD MMM YYYY, hh:mm A"
              timePickerProps={{ format: '12h' }}
              clearable
              {...form.getInputProps('appointmentAt')}
            />
          </SimpleGrid>
          <Textarea label="Notes" autosize minRows={2} {...form.getInputProps('notes')} />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={save.loading}>{lead?.id ? 'Save' : 'Add lead'}</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>
  );
}

export default function Leads() {
  const { user, branchId } = useAuth();
  const navigate = useNavigate();
  const d = useData('leads', 'users', 'branches');
  const call = useAction(logLeadCall);
  const [status, setStatus] = useState('active');
  const [q, setQ] = useState('');
  const [assignee, setAssignee] = useState('all');
  const [editing, setEditing] = useState(null);

  const scoped = inScope(d.leads, branchId);
  const counts = useMemo(() => Object.fromEntries(LEAD_STATUSES.map((s) => [s.value, scoped.filter((l) => l.status === s.value).length])), [scoped]);
  const userById = useMemo(() => Object.fromEntries(d.users.map((u) => [u.id, u])), [d.users]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const assignees = d.users.filter((u) => u.active && u.branchId && (!branchId || u.branchId === branchId));

  const rows = scoped.filter((l) => {
    if (status === 'active' && ['converted', 'lost'].includes(l.status)) return false;
    if (status !== 'active' && status !== 'all' && l.status !== status) return false;
    if (assignee === 'none' && l.assignedTo) return false;
    if (assignee !== 'all' && assignee !== 'none' && l.assignedTo !== assignee) return false;
    const term = q.trim().toLowerCase();
    return !term || l.name.toLowerCase().includes(term) || l.mobile.includes(term);
  });

  return (
    <>
      <PageHeader
        title="Lead pipeline"
        subtitle="Track prospects from first contact to conversion."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({})}>
            Add lead
          </Button>
        }
      />

      <SimpleGrid cols={{ base: 2, md: 4 }} mb="lg">
        <StatCard label="Total leads" value={scoped.length} icon={IconUsers} loading={d.loading} />
        <StatCard label="This month" value={scoped.filter((l) => dayjs(l.createdAt).isSame(dayjs(), 'month')).length} icon={IconCalendarEvent} color="green" loading={d.loading} />
        <StatCard
          label="Conversion rate"
          value={`${scoped.length ? Math.round((counts.converted / scoped.length) * 100) : 0}%`}
          icon={IconChartPie}
          color="yellow"
          loading={d.loading}
        />
        <StatCard
          label="Appointments due"
          value={scoped.filter((l) => l.status === 'appointment' && l.appointmentAt && !dayjs(l.appointmentAt).isAfter(dayjs(), 'day')).length}
          icon={IconPhoneCall}
          color="red"
          loading={d.loading}
        />
      </SimpleGrid>

      <Card mb="lg">
        <Stack gap="sm">
          <Chip.Group value={status} onChange={setStatus}>
            <Group gap={6}>
              <Chip value="active" size="sm">Active ({scoped.filter((l) => !['converted', 'lost'].includes(l.status)).length})</Chip>
              {LEAD_STATUSES.map((s) => (
                <Chip key={s.value} value={s.value} size="sm" color={s.color}>
                  {s.label} ({counts[s.value]})
                </Chip>
              ))}
              <Chip value="all" size="sm">All ({scoped.length})</Chip>
            </Group>
          </Chip.Group>
          <Group gap="sm" wrap="wrap">
            <TextInput placeholder="Search name or mobile" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ flex: 1, minWidth: 200 }} />
            <Select
              w={{ base: '100%', xs: 220 }}
              aria-label="Assigned to"
              value={assignee}
              onChange={setAssignee}
              data={[{ value: 'all', label: 'Anyone' }, { value: 'none', label: 'Unassigned' }, ...assignees.map((u) => ({ value: u.id, label: u.name }))]}
            />
          </Group>
        </Stack>
      </Card>

      <SectionCard title={`${rows.length} lead(s)`} icon={IconFilter} padding={0}>
        <DataTable
          loading={d.loading}
          rows={rows}
          minWidth={980}
          initialSort={{ key: 'updated', dir: 'desc' }}
          empty={<Empty icon={IconFilter} title="No leads match" description="Change the filters or add a new lead." />}
          columns={[
            { key: 'name', header: 'Name / mobile', mobile: 'title', sort: (l) => l.name, render: (l) => (<><Text size="sm" fw={500}>{l.name}</Text><Text size="xs" c="dimmed" className="num">{l.mobile}</Text></>) },
            { key: 'branch', header: 'Branch', hidden: !!branchId, render: (l) => branchById[l.branchId]?.name },
            { key: 'source', header: 'Source', sort: (l) => l.source, render: (l) => l.source },
            { key: 'status', header: 'Status', mobile: 'badge', sort: (l) => LEAD_STATUSES.findIndex((s) => s.value === l.status), render: (l) => <Badge color={leadStatus(l.status).color}>{leadStatus(l.status).label}</Badge> },
            { key: 'assigned', header: 'Assigned to', render: (l) => (l.assignedTo ? userById[l.assignedTo]?.name : <Text size="sm" c="dimmed">Unassigned</Text>) },
            {
              key: 'appt',
              header: 'Appointment',
              sort: (l) => l.appointmentAt,
              render: (l) =>
                l.appointmentAt ? (
                  <Text size="sm" c={dayjs(l.appointmentAt).isBefore(dayjs()) && l.status === 'appointment' ? 'red' : undefined}>
                    {fmtDateTime(l.appointmentAt)}
                  </Text>
                ) : (
                  '—'
                ),
            },
            { key: 'updated', header: 'Last updated', sort: (l) => l.updatedAt, render: (l) => <Tooltip label={fmtDateTime(l.updatedAt)}><Text size="sm">{fromNow(l.updatedAt)}</Text></Tooltip> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (l) => (
                <Group gap={4} justify="flex-end" wrap="nowrap">
                  <Tooltip label={`Call ${l.mobile}`}>
                    <ActionIcon variant="light" color="green" component="a" href={`tel:${l.mobile}`} onClick={() => call.run(l.id, user)} aria-label="Call">
                      <IconPhoneCall size={16} />
                    </ActionIcon>
                  </Tooltip>
                  <Tooltip label="Edit / update status">
                    <ActionIcon variant="default" onClick={() => setEditing(l)} aria-label="Edit lead">
                      <IconEdit size={16} />
                    </ActionIcon>
                  </Tooltip>
                  {!['converted', 'lost'].includes(l.status) && (
                    <Tooltip label="Customer is here — log walk-in">
                      <ActionIcon variant="default" onClick={() => navigate(`/walk-in?mobile=${l.mobile}`)} aria-label="Log walk-in">
                        <IconUserPlus size={16} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                </Group>
              ),
            },
          ]}
        />
      </SectionCard>

      {editing && <LeadModal lead={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </>
  );
}
