import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { Badge, Button, Card, Group, ScrollArea, SegmentedControl, SimpleGrid, Stack, Tabs, Text, TextInput, ThemeIcon } from '@mantine/core';
import { DatePickerInput, MonthPickerInput } from '@mantine/dates';
import { IconCalendar, IconClockHour4, IconFingerprint, IconLogout, IconUserCheck, IconUserOff, IconUsersGroup } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { signIn, signOut } from '../data/services';
import { fmtDate, fmtTime, hoursBetween, todayKey } from '../lib/format';
import { roleLabel } from '../config';
import { BranchSelect } from '../components/pickers';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard, StatCard } from '../components/ui';

const minutes = (a, b) => (a && b ? Math.max(0, dayjs(b).diff(dayjs(a), 'minute')) : 0);
const fmtMins = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;

export default function Attendance() {
  const { user, branchId: scopeBranch, can, isAdmin } = useAuth();
  const d = useData('attendance', 'users', 'branches');
  const doSignIn = useAction(signIn, { success: 'Signed in' });
  const doSignOut = useAction(signOut, { success: 'Signed out' });
  const [note, setNote] = useState('');
  const [teamDay, setTeamDay] = useState(todayKey());
  const [view, setView] = useState('day'); // day | month
  const [month, setMonth] = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
  const [status, setStatus] = useState('all');
  // Head office on "All branches" can narrow the team list here without changing the header switcher.
  const [pickedBranch, setPickedBranch] = useState(null);
  const branchId = scopeBranch ?? pickedBranch;

  const today = todayKey();
  const mine = d.attendance.filter((a) => a.userId === user.id).sort((a, b) => b.signIn.localeCompare(a.signIn));
  const todays = mine.filter((a) => a.date === today);
  const openSession = todays.find((a) => !a.signOut);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);

  const staff = d.users.filter((u) => u.active && u.role !== 'admin' && (!branchId || u.branchId === branchId));
  const isTodayTeam = teamDay === today;
  const team = staff.map((u) => {
    const recs = d.attendance.filter((a) => a.userId === u.id && a.date === teamDay).sort((a, b) => a.signIn.localeCompare(b.signIn));
    const open = recs.some((r) => !r.signOut);
    const state = !recs.length ? 'absent' : open ? (isTodayTeam ? 'working' : 'missed') : 'present';
    return { id: u.id, user: u, first: recs[0]?.signIn ?? null, last: open ? null : recs.at(-1)?.signOut ?? null, mins: recs.reduce((t, r) => t + minutes(r.signIn, r.signOut), 0), state };
  });
  const stateCount = (k) => team.filter((r) => (k === 'here' ? r.state !== 'absent' : r.state === k)).length;
  const teamRows = team.filter((r) => status === 'all' || (status === 'here' ? r.state !== 'absent' : r.state === status));

  // Month view: days present, hours and missed sign-outs per person (useful for salary).
  const monthStart = dayjs(month).startOf('month');
  const monthEnd = monthStart.endOf('month').isAfter(dayjs()) ? dayjs().startOf('day') : monthStart.endOf('month').startOf('day');
  const spanDays = Math.max(0, monthEnd.diff(monthStart, 'day') + 1);
  const workDays = Array.from({ length: spanDays }, (_, i) => monthStart.add(i, 'day')).filter((x) => x.day() !== 0).length; // Sundays off
  const monthRows = staff.map((u) => {
    const recs = d.attendance.filter((a) => a.userId === u.id && dayjs(a.date).isSame(monthStart, 'month'));
    const days = new Set(recs.map((r) => r.date)).size;
    return { id: u.id, user: u, days, mins: recs.reduce((t, r) => t + minutes(r.signIn, r.signOut), 0), missed: recs.filter((r) => !r.signOut && r.date !== today).length };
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

        <Tabs defaultValue={isAdmin ? 'team' : 'mine'}>
          <Tabs.List mb="md">
            <Tabs.Tab value="mine" leftSection={<IconClockHour4 size={16} />}>My attendance</Tabs.Tab>
            {can('team.view') && <Tabs.Tab value="team" leftSection={<IconUsersGroup size={16} />}>{isAdmin && !scopeBranch ? 'All team' : 'Team'}</Tabs.Tab>}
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
            <Stack gap="lg">
              <Group gap="sm" wrap="wrap" align="flex-end">
                <SegmentedControl size="sm" value={view} onChange={setView} data={[{ value: 'day', label: 'Day' }, { value: 'month', label: 'Month' }]} />
                {view === 'day' ? (
                  <DatePickerInput value={teamDay} onChange={(v) => setTeamDay(v ?? todayKey())} maxDate={todayKey()} valueFormat="DD MMM YYYY" leftSection={<IconCalendar size={16} />} w={170} aria-label="Day" />
                ) : (
                  <MonthPickerInput value={month} onChange={(v) => setMonth(v ?? dayjs().startOf('month').format('YYYY-MM-DD'))} maxDate={todayKey()} valueFormat="MMM YYYY" leftSection={<IconCalendar size={16} />} w={150} aria-label="Month" />
                )}
                {!scopeBranch && <BranchSelect label={null} placeholder="All branches" clearable value={pickedBranch} onChange={setPickedBranch} w={220} aria-label="Branch" />}
              </Group>

              {view === 'day' ? (
                <>
                  <SimpleGrid cols={{ base: 2, md: 4 }}>
                    <StatCard label="Staff" value={team.length} icon={IconUsersGroup} color="gray" loading={d.loading} hint={branchId ? branchById[branchId]?.name : 'All branches'} />
                    <StatCard label={isTodayTeam ? 'Came in' : 'Present'} value={stateCount('here')} icon={IconUserCheck} color="green" loading={d.loading} hint={isTodayTeam ? `${stateCount('working')} working now` : fmtDate(teamDay)} />
                    <StatCard label="Absent" value={stateCount('absent')} icon={IconUserOff} color={stateCount('absent') ? 'red' : 'gray'} loading={d.loading} hint="No sign-in" />
                    <StatCard label="Missed sign-out" value={stateCount('missed')} icon={IconClockHour4} color={stateCount('missed') ? 'orange' : 'gray'} loading={d.loading} hint={isTodayTeam ? 'Shown for past days' : 'Forgot to sign out'} />
                  </SimpleGrid>
                  <SectionCard title={`Team attendance · ${fmtDate(teamDay)}`} icon={IconUsersGroup} padding={0}>
                    <ScrollArea type="never" px="sm" pt="sm">
                      <SegmentedControl
                        size="xs"
                        value={status}
                        onChange={setStatus}
                        data={[
                          { value: 'all', label: `All ${team.length}` },
                          { value: 'here', label: `Present ${stateCount('here')}` },
                          { value: 'absent', label: `Absent ${stateCount('absent')}` },
                          ...(isTodayTeam ? [] : [{ value: 'missed', label: `Missed sign-out ${stateCount('missed')}` }]),
                        ]}
                      />
                    </ScrollArea>
                    <DataTable
                      rows={teamRows}
                      loading={d.loading}
                      minWidth={680}
                      initialSort={{ key: 'branch', dir: 'asc' }}
                      empty={<Empty title={team.length ? 'Nobody in this list' : 'No staff in this branch'} />}
                      columns={[
                        { key: 'name', header: 'Name', mobile: 'title', sort: (r) => r.user.name, render: (r) => (<><Text size="sm" fw={500}>{r.user.name}</Text><Text size="xs" c="dimmed">{roleLabel(r.user, user)}</Text></>) },
                        { key: 'branch', header: 'Branch', hidden: !!branchId, sort: (r) => branchById[r.user.branchId]?.name ?? '', render: (r) => branchById[r.user.branchId]?.name },
                        {
                          key: 'status',
                          header: 'Status',
                          mobile: 'badge',
                          render: (r) => ({ working: <Badge color="green">Working</Badge>, present: <Badge color="blue">Present</Badge>, missed: <Badge color="orange">Missed sign-out</Badge>, absent: <Badge color="gray">Absent</Badge> })[r.state],
                        },
                        { key: 'in', header: 'First sign in', sort: (r) => r.first ?? '', render: (r) => fmtTime(r.first) },
                        { key: 'out', header: 'Last sign out', render: (r) => fmtTime(r.last) },
                        { key: 'hours', header: 'Hours', align: 'right', sort: (r) => r.mins, render: (r) => (r.mins ? fmtMins(r.mins) : '—') },
                      ]}
                    />
                  </SectionCard>
                </>
              ) : (
                <SectionCard title={`Monthly summary · ${monthStart.format('MMMM YYYY')}`} icon={IconCalendar} padding={0}>
                  <DataTable
                    rows={monthRows}
                    loading={d.loading}
                    minWidth={640}
                    initialSort={{ key: 'branch', dir: 'asc' }}
                    empty={<Empty title="No staff in this branch" />}
                    columns={[
                      { key: 'name', header: 'Name', mobile: 'title', sort: (r) => r.user.name, render: (r) => (<><Text size="sm" fw={500}>{r.user.name}</Text><Text size="xs" c="dimmed">{roleLabel(r.user, user)}</Text></>) },
                      { key: 'branch', header: 'Branch', hidden: !!branchId, sort: (r) => branchById[r.user.branchId]?.name ?? '', render: (r) => branchById[r.user.branchId]?.name },
                      { key: 'days', header: 'Days present', align: 'right', mobile: 'badge', sort: (r) => r.days, render: (r) => <Text size="sm" fw={600} className="num">{r.days}<Text span size="xs" c="dimmed"> / {workDays}</Text></Text> },
                      { key: 'absent', header: 'Days absent', align: 'right', sort: (r) => workDays - r.days, render: (r) => <Text size="sm" c={workDays - r.days > 0 ? 'red' : 'dimmed'} className="num">{Math.max(0, workDays - r.days)}</Text> },
                      { key: 'hours', header: 'Total hours', align: 'right', sort: (r) => r.mins, render: (r) => <span className="num">{r.mins ? fmtMins(r.mins) : '—'}</span> },
                      { key: 'avg', header: 'Avg / day', align: 'right', render: (r) => <span className="num">{r.days && r.mins ? fmtMins(Math.round(r.mins / r.days)) : '—'}</span> },
                      { key: 'missed', header: 'Missed sign-outs', align: 'right', sort: (r) => r.missed, render: (r) => (r.missed ? <Badge color="orange" variant="light">{r.missed}</Badge> : <Text size="sm" c="dimmed">0</Text>) },
                    ]}
                  />
                  <Text size="xs" c="dimmed" px="lg" py="sm">Working days count Monday to Saturday{monthStart.isSame(dayjs(), 'month') ? ', up to today' : ''}.</Text>
                </SectionCard>
              )}
            </Stack>
          </Tabs.Panel>
        </Tabs>
      </Stack>
    </>
  );
}
