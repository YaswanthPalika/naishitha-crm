import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Badge, Button, Card, Group, Stack, Tabs, Text, TextInput, ThemeIcon } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconCalendar, IconClockHour4, IconFingerprint, IconLogout, IconUsersGroup } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { signIn, signOut } from '../data/services';
import { fmtDate, fmtTime, hoursBetween, todayKey } from '../lib/format';
import { ROLE_LABEL } from '../config';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard } from '../components/ui';

export default function Attendance() {
  const { user, branchId, can } = useAuth();
  const d = useData('attendance', 'users', 'branches');
  const doSignIn = useAction(signIn, { success: 'Signed in' });
  const doSignOut = useAction(signOut, { success: 'Signed out' });
  const [note, setNote] = useState('');
  const [teamDay, setTeamDay] = useState(todayKey());

  const today = todayKey();
  const mine = d.attendance.filter((a) => a.userId === user.id).sort((a, b) => b.signIn.localeCompare(a.signIn));
  const todays = mine.filter((a) => a.date === today);
  const openSession = todays.find((a) => !a.signOut);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);

  const team = d.users
    .filter((u) => u.active && u.role !== 'admin' && (!branchId || u.branchId === branchId))
    .map((u) => {
      const recs = d.attendance.filter((a) => a.userId === u.id && a.date === teamDay).sort((a, b) => a.signIn.localeCompare(b.signIn));
      return { id: u.id, user: u, first: recs[0]?.signIn ?? null, last: recs.at(-1)?.signOut ?? null, working: recs.some((r) => !r.signOut), present: recs.length > 0 };
    });

  return (
    <>
      <PageHeader title="Attendance" subtitle={dayjs().format('dddd, DD MMMM YYYY')} />

      <Stack gap="lg">
        <Card>
          <Group justify="space-between" wrap="wrap" gap="md">
            <Group gap="md">
              <ThemeIcon size={48} radius="xl" variant="light" color={openSession ? 'green' : todays.length ? 'gray' : 'orange'}>
                <IconClockHour4 size={26} />
              </ThemeIcon>
              <div>
                <Text size="sm" c="dimmed">Today</Text>
                <Text fw={600} fz="lg">
                  {openSession
                    ? `Signed in at ${fmtTime(openSession.signIn)}`
                    : todays.length
                      ? `Signed out at ${fmtTime(todays[0].signOut)}`
                      : 'Not signed in yet'}
                </Text>
                {openSession && <Text size="sm" c="dimmed">Working for {hoursBetween(openSession.signIn, new Date().toISOString())}</Text>}
              </div>
            </Group>
            <Group gap="sm" wrap="nowrap">
              {!openSession && <TextInput placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.currentTarget.value)} w={{ base: 160, sm: 240 }} />}
              {openSession ? (
                <Button color="red" variant="light" leftSection={<IconLogout size={18} />} loading={doSignOut.loading} onClick={() => doSignOut.run(user)}>
                  Sign out
                </Button>
              ) : (
                <Button color="green" leftSection={<IconFingerprint size={18} />} loading={doSignIn.loading} onClick={async () => { if (await doSignIn.run(user, note)) setNote(''); }}>
                  Sign in
                </Button>
              )}
            </Group>
          </Group>
        </Card>

        <Tabs defaultValue="mine">
          <Tabs.List mb="md">
            <Tabs.Tab value="mine" leftSection={<IconClockHour4 size={16} />}>My attendance</Tabs.Tab>
            {can('team.view') && <Tabs.Tab value="team" leftSection={<IconUsersGroup size={16} />}>Team</Tabs.Tab>}
          </Tabs.List>

          <Tabs.Panel value="mine">
            <Card padding={0}>
              <DataTable
                rows={mine}
                loading={d.loading}
                minWidth={560}
                empty={<Empty icon={IconClockHour4} title="No attendance yet" />}
                columns={[
                  { key: 'date', header: 'Date', render: (a) => fmtDate(a.date) },
                  { key: 'in', header: 'Sign in', render: (a) => fmtTime(a.signIn) },
                  { key: 'out', header: 'Sign out', render: (a) => (a.signOut ? fmtTime(a.signOut) : a.date === today ? <Badge color="green">Working</Badge> : <Badge color="orange">Missed sign-out</Badge>) },
                  { key: 'hours', header: 'Hours', render: (a) => hoursBetween(a.signIn, a.signOut) ?? '—' },
                  { key: 'note', header: 'Note', render: (a) => a.note || '—' },
                ]}
              />
            </Card>
          </Tabs.Panel>

          <Tabs.Panel value="team">
            <SectionCard
              title="Team attendance"
              icon={IconUsersGroup}
              padding={0}
              actions={<DatePickerInput size="xs" value={teamDay} onChange={(v) => setTeamDay(v ?? todayKey())} maxDate={todayKey()} valueFormat="DD MMM YYYY" leftSection={<IconCalendar size={14} />} w={160} />}
            >
              <DataTable
                rows={team}
                minWidth={640}
                empty={<Empty title="No staff in this branch" />}
                columns={[
                  { key: 'name', header: 'Name', render: (r) => (<><Text size="sm" fw={500}>{r.user.name}</Text><Text size="xs" c="dimmed">{ROLE_LABEL[r.user.role]}</Text></>) },
                  { key: 'branch', header: 'Branch', hidden: !!branchId, render: (r) => branchById[r.user.branchId]?.name },
                  { key: 'status', header: 'Status', render: (r) => (r.working ? <Badge color="green">Working</Badge> : r.present ? <Badge color="blue">Present</Badge> : <Badge color="gray">Absent</Badge>) },
                  { key: 'in', header: 'First sign in', render: (r) => fmtTime(r.first) },
                  { key: 'out', header: 'Last sign out', render: (r) => fmtTime(r.last) },
                  { key: 'hours', header: 'Hours', render: (r) => hoursBetween(r.first, r.last) ?? '—' },
                ]}
              />
            </SectionCard>
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </>
  );
}
