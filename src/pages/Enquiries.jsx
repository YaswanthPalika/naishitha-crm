import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { ActionIcon, Alert, Anchor, Badge, Button, Group, ScrollArea, SegmentedControl, Stack, Text, Textarea, Tooltip } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconCalendarEvent, IconCheck, IconInfoCircle, IconMessageQuestion, IconRotate, IconUserPlus } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { updateEnquiry } from '../data/services';
import { inScope } from '../data/selectors';
import { fmtDate, fmtDateTime, todayKey } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard } from '../components/ui';

function FollowUpBadge({ date, status }) {
  if (!date) return <Text size="sm" c="dimmed">—</Text>;
  const today = todayKey();
  if (status === 'open' && date < today) return <Badge color="red">Overdue · {fmtDate(date)}</Badge>;
  if (status === 'open' && date === today) return <Badge color="orange">Today</Badge>;
  return <Text size="sm">{fmtDate(date)}</Text>;
}

export default function Enquiries() {
  const { user, branchId } = useAuth();
  const navigate = useNavigate();
  const d = useData('enquiries', 'customers', 'branches');
  const update = useAction(updateEnquiry, { success: 'Enquiry updated' });
  const [filter, setFilter] = useState('open');
  const [editing, setEditing] = useState(null);
  const [follow, setFollow] = useState(null);
  const [note, setNote] = useState('');

  const customerById = useMemo(() => Object.fromEntries(d.customers.map((c) => [c.id, c])), [d.customers]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  const today = todayKey();
  const scoped = inScope(d.enquiries, branchId);
  const due = scoped.filter((e) => e.status === 'open' && e.followUpDate && e.followUpDate <= today);
  const rows = scoped.filter((e) => (filter === 'all' ? true : filter === 'due' ? due.includes(e) : e.status === filter));

  return (
    <>
      <PageHeader title="Walk-in enquiries" subtitle="Customers who visited without gold. Each one is also added to the lead pipeline as a warm lead." />

      <Stack gap="lg">
        {due.length > 0 && (
          <Alert color="orange" icon={<IconInfoCircle size={18} />} title={`${due.length} follow-up(s) due today or overdue`}>
            Call these customers and update the follow-up date or close the enquiry.
          </Alert>
        )}

        <SectionCard title="Enquiries" icon={IconMessageQuestion} padding={0}>
          <ScrollArea type="never" px="sm" pt="sm">
            <SegmentedControl
              size="xs"
              value={filter}
              onChange={setFilter}
              data={[
                { value: 'open', label: 'Open' },
                { value: 'due', label: `Due (${due.length})` },
                { value: 'closed', label: 'Closed' },
                { value: 'all', label: 'All' },
              ]}
            />
          </ScrollArea>
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={900}
            initialSort={{ key: 'follow', dir: 'asc' }}
            empty={<Empty icon={IconMessageQuestion} title="No enquiries" description="Log one from New walk-in → No, enquiry only." />}
            columns={[
              { key: 'date', header: 'Date', sort: (e) => e.createdAt, render: (e) => fmtDateTime(e.createdAt) },
              {
                key: 'customer',
                header: 'Customer',
                mobile: 'title',
                sort: (e) => customerById[e.customerId]?.name,
                render: (e) => (
                  <>
                    <Anchor component={Link} to={`/customers/${e.customerId}`} size="sm" fw={500}>{customerById[e.customerId]?.name}</Anchor>
                    <Text size="xs" c="dimmed">{customerById[e.customerId]?.mobile}</Text>
                  </>
                ),
              },
              { key: 'branch', header: 'Branch', hidden: !!branchId, render: (e) => branchById[e.branchId]?.name },
              { key: 'note', header: 'What they asked', render: (e) => <Text size="sm" lineClamp={2} maw={320}>{e.note || '—'}</Text> },
              { key: 'follow', header: 'Follow-up', sort: (e) => (e.status === 'open' ? e.followUpDate ?? '9999' : 'zzzz'), render: (e) => <FollowUpBadge date={e.followUpDate} status={e.status} /> },
              { key: 'status', header: 'Status', mobile: 'badge', render: (e) => <Badge color={e.status === 'open' ? 'blue' : 'gray'}>{e.status === 'open' ? 'Open' : 'Closed'}</Badge> },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (e) => (
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    {e.status === 'open' ? (
                      <>
                        <Tooltip label="Reschedule follow-up">
                          <ActionIcon variant="default" aria-label="Reschedule" onClick={() => { setEditing(e); setFollow(e.followUpDate); setNote(e.note); }}>
                            <IconCalendarEvent size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label="Customer is here — log walk-in">
                          <ActionIcon variant="default" aria-label="Log walk-in" onClick={() => navigate(`/walk-in?mobile=${customerById[e.customerId]?.mobile}`)}>
                            <IconUserPlus size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label="Close enquiry">
                          <ActionIcon variant="light" color="green" aria-label="Close" onClick={() => update.run(e.id, { status: 'closed' }, user)}>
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

      <FormModal opened={!!editing} onClose={() => setEditing(null)} title="Reschedule follow-up" size="md">
        <Stack>
          <DatePickerInput label="Follow-up date" value={follow} onChange={setFollow} minDate={dayjs().format('YYYY-MM-DD')} valueFormat="DD MMM YYYY" clearable />
          <Textarea label="Note" autosize minRows={2} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
          <Group justify="flex-end" grow>
            <Button variant="default" onClick={() => setEditing(null)}>Cancel</Button>
            <Button
              loading={update.loading}
              onClick={async () => {
                if (await update.run(editing.id, { followUpDate: follow, note: note.trim() }, user)) setEditing(null);
              }}
            >
              Save
            </Button>
          </Group>
        </Stack>
      </FormModal>
    </>
  );
}
