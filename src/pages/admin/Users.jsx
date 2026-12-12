import { useMemo, useState } from 'react';
import {
  ActionIcon, Autocomplete, Avatar, Badge, Button, Card, Chip, Divider, Drawer, Group, Menu, NumberInput, Paper, PasswordInput, Rating,
  SegmentedControl, Select, SimpleGrid, Stack, Text, Textarea, TextInput, Title,
} from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { useMediaQuery } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import {
  IconCash, IconDots, IconEdit, IconPlus, IconSearch, IconStar, IconTrophy, IconUserCheck, IconUserOff, IconUsersGroup,
} from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { createUser, setUserActive, updateUser } from '../../data/services';
import { initials, fmtDate, fmtDateTime, grams, inr, maskAccount, todayKey } from '../../lib/format';
import { digits, isMobile, mobileDigits } from '../../lib/validators';
import { PERF_PERIODS, performanceByUser, tenure } from '../../lib/staffPerformance';
import { roleLabels, roleOf } from '../../config';
import { BranchSelect } from '../../components/pickers';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard, StatCard } from '../../components/ui';

const ROLE_COLORS = { admin: 'gold', gst_admin: 'gold', manager: 'blue' };
const headOffice = (role) => role === 'admin' || role === 'gst_admin';
const DESIGNATIONS = ['Managing director', 'Accounts & GST officer', 'Branch manager', 'Assistant manager', 'Gold appraiser', 'Customer executive', 'Cashier', 'Tele-caller', 'Field executive'];

function FormSection({ title, children }) {
  return (
    <Stack gap="sm">
      <Divider label={<Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: 0.6 }}>{title}</Text>} labelPosition="left" />
      {children}
    </Stack>
  );
}

function UserModal({ existing, onClose }) {
  const { user } = useAuth();
  const create = useAction(createUser, { success: (u) => `${u.name} can now sign in as "${u.username}"` });
  const update = useAction(updateUser, { success: 'User updated' });
  const form = useForm({
    initialValues: {
      name: existing?.name ?? '',
      username: existing?.username ?? '',
      password: '',
      role: existing ? (roleOf(existing) === 'staff' ? 'manager' : roleOf(existing)) : 'manager',
      branchId: existing?.branchId ?? null,
      phone: existing?.phone ?? '',
      employeeCode: existing?.employeeCode ?? '',
      designation: existing?.designation ?? '',
      joinDate: existing?.joinDate ?? null,
      dateOfBirth: existing?.dateOfBirth ?? null,
      email: existing?.email ?? '',
      address: existing?.address ?? '',
      aadhaarLast4: existing?.aadhaarLast4 ?? '',
      emergencyContact: { name: existing?.emergencyContact?.name ?? '', phone: existing?.emergencyContact?.phone ?? '' },
      monthlySalary: existing?.monthlySalary ?? '',
      salaryMode: existing?.salaryMode ?? null,
      salaryBank: { bankName: existing?.salaryBank?.bankName ?? '', accountNo: existing?.salaryBank?.accountNo ?? '', ifsc: existing?.salaryBank?.ifsc ?? '' },
      performanceRating: existing?.performanceRating ?? 0,
      performanceNote: existing?.performanceNote ?? '',
      notes: existing?.notes ?? '',
    },
    validate: {
      name: (v) => (v.trim() ? null : 'Required'),
      username: (v) => (/^[a-z0-9._-]{3,30}$/.test(v) ? null : '3–30 lowercase letters, digits, . _ -'),
      password: (v) => (existing && !v ? null : v.length >= 8 ? null : 'At least 8 characters'),
      branchId: (v, a) => (!headOffice(a.role) && !v ? 'Select a branch' : null),
      phone: (v) => (!v || isMobile(v) ? null : 'Not a valid mobile'),
      email: (v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : 'Not a valid email'),
      aadhaarLast4: (v) => (!v || /^\d{4}$/.test(v) ? null : 'Exactly 4 digits'),
      monthlySalary: (v) => (v === '' || Number(v) >= 0 ? null : 'Cannot be negative'),
      joinDate: (v) => (!v || v <= todayKey() ? null : 'Cannot be in the future'),
      emergencyContact: { phone: (v) => (!v || isMobile(v) ? null : 'Not a valid mobile') },
      salaryBank: { ifsc: (v, a) => (a.salaryMode !== 'bank' || !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v) ? null : 'Not a valid IFSC') },
    },
  });

  const submit = form.onSubmit(async (v) => {
    const data = { ...v, performanceRating: v.performanceRating || null };
    const ok = existing ? await update.run(existing.id, data, user) : await create.run(data, user);
    if (ok) onClose();
  });

  return (
    <FormModal onClose={onClose} title={existing ? `Edit ${existing.name}` : 'Add employee'} size="xl">
      <form onSubmit={submit}>
        <Stack gap="lg">
          <FormSection title="Login & role">
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput label="Full name" withAsterisk {...form.getInputProps('name')} />
              <TextInput label="Mobile" inputMode="numeric" {...form.getInputProps('phone')} onChange={(e) => form.setFieldValue('phone', mobileDigits(e.currentTarget.value))} />
              <TextInput label="Username" withAsterisk {...form.getInputProps('username')} onChange={(e) => form.setFieldValue('username', e.currentTarget.value.toLowerCase())} />
              <PasswordInput
                label={existing ? 'New password' : 'Password'}
                withAsterisk={!existing}
                description={existing ? 'Leave blank to keep the current password' : 'Share this with the user. Only head office can change it later.'}
                {...form.getInputProps('password')}
              />
              <Select
                label="Role"
                data={Object.entries(roleLabels(user)).map(([value, label]) => ({ value, label }))}
                {...form.getInputProps('role')}
                disabled={existing?.id === user.id}
                allowDeselect={false}
              />
              {!headOffice(form.values.role) && <BranchSelect withAsterisk {...form.getInputProps('branchId')} />}
            </SimpleGrid>
            <Text size="xs" c="dimmed">
              {user.gstOnly
                ? 'Admins run head office: approvals, payments, rates, branches and users. Branch managers handle walk-ins, estimates, bills, cash and recovery for their branch.'
                : 'Super admin sees everything. Admin (GST bills) has the same powers but only sees GST bills. Branch managers handle walk-ins, estimates, bills, cash and recovery for their branch.'}
            </Text>
          </FormSection>

          <FormSection title="Personal details">
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <DateInput label="Date of birth" placeholder="Pick date" valueFormat="DD MMM YYYY" maxDate={todayKey()} clearable {...form.getInputProps('dateOfBirth')} />
              <TextInput label="Email" placeholder="name@example.com" {...form.getInputProps('email')} />
              <TextInput
                label="Aadhaar (last 4 digits)"
                description="Only the last 4 digits are stored"
                placeholder="XXXX"
                inputMode="numeric"
                {...form.getInputProps('aadhaarLast4')}
                onChange={(e) => form.setFieldValue('aadhaarLast4', digits(e.currentTarget.value, 4))}
              />
              <Textarea label="Address" autosize minRows={1} {...form.getInputProps('address')} />
              <TextInput label="Emergency contact name" {...form.getInputProps('emergencyContact.name')} />
              <TextInput
                label="Emergency contact mobile"
                inputMode="numeric"
                {...form.getInputProps('emergencyContact.phone')}
                onChange={(e) => form.setFieldValue('emergencyContact.phone', mobileDigits(e.currentTarget.value))}
              />
            </SimpleGrid>
          </FormSection>

          <FormSection title="Employment & salary">
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput label="Employee code" placeholder="Auto (EMP-0008)" description={existing ? undefined : 'Leave blank to assign the next number'} {...form.getInputProps('employeeCode')} />
              <Autocomplete label="Designation" placeholder="Select or type" data={DESIGNATIONS} {...form.getInputProps('designation')} />
              <DateInput label="Joining date" placeholder="Pick date" valueFormat="DD MMM YYYY" maxDate={todayKey()} clearable {...form.getInputProps('joinDate')} />
              <NumberInput label="Monthly salary" prefix="₹ " min={0} thousandSeparator="," thousandsGroupStyle="lakh" decimalScale={0} {...form.getInputProps('monthlySalary')} />
              <Select
                label="Salary paid by"
                placeholder="Select"
                data={[{ value: 'bank', label: 'Bank transfer' }, { value: 'cash', label: 'Cash' }]}
                clearable
                {...form.getInputProps('salaryMode')}
              />
            </SimpleGrid>
            {form.values.salaryMode === 'bank' && (
              <SimpleGrid cols={{ base: 1, sm: 3 }}>
                <TextInput label="Bank name" {...form.getInputProps('salaryBank.bankName')} />
                <TextInput label="Account number" inputMode="numeric" {...form.getInputProps('salaryBank.accountNo')} onChange={(e) => form.setFieldValue('salaryBank.accountNo', digits(e.currentTarget.value, 18))} />
                <TextInput label="IFSC" {...form.getInputProps('salaryBank.ifsc')} onChange={(e) => form.setFieldValue('salaryBank.ifsc', e.currentTarget.value.toUpperCase().slice(0, 11))} />
              </SimpleGrid>
            )}
          </FormSection>

          <FormSection title="Performance review">
            <Group gap="sm" align="center">
              <Text size="sm" fw={500}>Rating</Text>
              <Rating size="lg" value={form.values.performanceRating} onChange={(v) => form.setFieldValue('performanceRating', v)} />
              {form.values.performanceRating > 0 && (
                <Button size="compact-xs" variant="subtle" color="gray" onClick={() => form.setFieldValue('performanceRating', 0)}>Clear</Button>
              )}
            </Group>
            <Textarea label="Review note" placeholder="Strengths, what to improve" autosize minRows={2} {...form.getInputProps('performanceNote')} />
            <Textarea label="Other notes" placeholder="Optional" autosize minRows={1} {...form.getInputProps('notes')} />
          </FormSection>

          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={create.loading || update.loading}>{existing ? 'Save' : 'Create employee'}</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text size="sm" fw={500}>{value || '—'}</Text>
    </div>
  );
}

function Metric({ label, value, hint }) {
  return (
    <Paper withBorder p="sm" radius="md">
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={700} className="num">{value}</Text>
      {hint && <Text size="xs" c="dimmed">{hint}</Text>}
    </Paper>
  );
}

function UserDrawer({ u, perf, period, branchById, gstOnly, onClose, onEdit }) {
  const phone = useMediaQuery('(max-width: 48em)');
  const { user: viewer } = useAuth();
  const role = u ? roleOf(u) : null;
  const ROLE_LABEL = roleLabels(viewer);
  return (
    <Drawer opened={!!u} onClose={onClose} position="right" size={phone ? '100%' : 520} title={<Text fw={700}>Employee details</Text>}>
      {u && (
        <Stack gap="lg">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <Group gap="sm" wrap="nowrap">
              <Avatar radius="xl" size={52} color={ROLE_COLORS[role]}>{initials(u.name)}</Avatar>
              <div>
                <Title order={4}>{u.name}</Title>
                <Text size="sm" c="dimmed">{u.designation || ROLE_LABEL[role]} · @{u.username}</Text>
                <Group gap={6} mt={4}>
                  <Badge color={ROLE_COLORS[role]}>{ROLE_LABEL[role]}</Badge>
                  <Badge color={u.active ? 'green' : 'gray'} variant="light">{u.active ? 'Active' : 'Inactive'}</Badge>
                </Group>
              </div>
            </Group>
            <Button size="xs" variant="light" leftSection={<IconEdit size={14} />} onClick={onEdit}>Edit</Button>
          </Group>

          <div>
            <Text fw={600} mb="xs">Performance · {PERF_PERIODS[period].label}</Text>
            <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs">
              <Metric label="Bills" value={perf.bills} />
              <Metric label="Gold bought" value={grams(perf.gold)} />
              <Metric label="Payout" value={inr(perf.payout)} />
              {!gstOnly && <Metric label="Margin earned" value={inr(perf.margin)} />}
              <Metric label="Walk-ins logged" value={perf.walkIns} />
              <Metric label="Estimates" value={perf.estimates} hint={perf.conversion == null ? undefined : `${perf.conversion}% converted`} />
              <Metric label="Days present" value={perf.present} hint={perf.late ? `${perf.late} late sign-in${perf.late === 1 ? '' : 's'}` : 'No late sign-ins'} />
            </SimpleGrid>
            <Paper withBorder p="sm" radius="md" mt="xs">
              <Group gap="sm">
                <Text size="sm" fw={500}>Review</Text>
                {u.performanceRating ? <Rating value={u.performanceRating} readOnly /> : <Text size="sm" c="dimmed">Not rated</Text>}
              </Group>
              {u.performanceNote && <Text size="sm" mt={4}>{u.performanceNote}</Text>}
            </Paper>
          </div>

          <div>
            <Text fw={600} mb="xs">Employment & salary</Text>
            <SimpleGrid cols={2} spacing="sm">
              <Field label="Employee code" value={u.employeeCode} />
              <Field label="Branch" value={u.branchId ? branchById[u.branchId]?.name : 'Head office'} />
              <Field label="Joined" value={u.joinDate ? `${fmtDate(u.joinDate)} (${tenure(u.joinDate) || 'today'})` : null} />
              <Field label="Monthly salary" value={u.monthlySalary != null ? inr(u.monthlySalary) : null} />
              <Field label="Salary paid by" value={u.salaryMode === 'bank' ? 'Bank transfer' : u.salaryMode === 'cash' ? 'Cash' : null} />
              {u.salaryMode === 'bank' && (
                <Field label="Salary account" value={u.salaryBank?.accountNo ? `${u.salaryBank.bankName} ${maskAccount(u.salaryBank.accountNo)}` : null} />
              )}
              <Field label="Last login" value={u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'Never'} />
            </SimpleGrid>
          </div>

          <div>
            <Text fw={600} mb="xs">Personal</Text>
            <SimpleGrid cols={2} spacing="sm">
              <Field label="Mobile" value={u.phone} />
              <Field label="Email" value={u.email} />
              <Field label="Date of birth" value={u.dateOfBirth ? fmtDate(u.dateOfBirth) : null} />
              <Field label="Aadhaar" value={u.aadhaarLast4 ? `XXXX XXXX ${u.aadhaarLast4}` : null} />
              <Field label="Emergency contact" value={u.emergencyContact?.name ? `${u.emergencyContact.name}${u.emergencyContact.phone ? ` · ${u.emergencyContact.phone}` : ''}` : null} />
              <Field label="Address" value={u.address} />
            </SimpleGrid>
            {u.notes && <Text size="sm" mt="sm" c="dimmed">{u.notes}</Text>}
          </div>
        </Stack>
      )}
    </Drawer>
  );
}

export default function Users() {
  const { user, branchId, gstOnly } = useAuth();
  const d = useData('users', 'branches', 'transactions', 'estimates', 'visits', 'attendance');
  const toggle = useAction(setUserActive, { success: (u) => `${u.name} is now ${u.active ? 'active' : 'inactive'}` });
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [period, setPeriod] = useState('week');
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);

  const perf = useMemo(
    () => performanceByUser({ users: d.users, transactions: d.transactions, estimates: d.estimates, visits: d.visits, attendance: d.attendance }, period, gstOnly),
    [d.users, d.transactions, d.estimates, d.visits, d.attendance, period, gstOnly],
  );

  const ROLE_LABEL = roleLabels(user);
  const inBranch = d.users.filter((u) => !u.hidden && (!branchId || u.branchId === branchId || u.role === 'admin'));
  const roleCount = (r) => inBranch.filter((u) => roleOf(u) === r).length;
  const rows = inBranch.filter((u) => {
    if (role !== 'all' && roleOf(u) !== role) return false;
    const t = q.trim().toLowerCase();
    return !t || [u.name, u.username, u.employeeCode, u.designation, u.phone].some((v) => v?.toLowerCase().includes(t));
  });

  const active = inBranch.filter((u) => u.active);
  const salaryBill = active.reduce((s, u) => s + (Number(u.monthlySalary) || 0), 0);
  const rated = active.filter((u) => u.performanceRating);
  const avgRating = rated.length ? rated.reduce((s, u) => s + u.performanceRating, 0) / rated.length : null;
  const top = active
    .filter((u) => u.branchId)
    .map((u) => ({ u, p: perf[u.id] }))
    .filter((x) => x.p?.payout > 0)
    .sort((a, b) => b.p.payout - a.p.payout)[0];
  const viewingUser = viewing ? d.users.find((u) => u.id === viewing) : null;

  return (
    <>
      <PageHeader
        title="Users"
        subtitle="Employees who can sign in: role, branch, salary and performance."
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({})}>Add employee</Button>}
      />

      <Stack gap="lg">
        <SimpleGrid cols={{ base: 2, lg: 4 }}>
          <StatCard label="Active employees" value={active.length} icon={IconUsersGroup} color="blue" loading={d.loading} hint={`${inBranch.length - active.length} inactive`} />
          <StatCard label="Monthly salary bill" value={inr(salaryBill)} icon={IconCash} color="green" loading={d.loading} hint="Active employees" />
          <StatCard label="Average rating" value={avgRating ? `${avgRating.toFixed(1)} / 5` : '—'} icon={IconStar} color="yellow" loading={d.loading} hint={`${rated.length} rated`} />
          <StatCard
            label={`Top performer · ${PERF_PERIODS[period].label.toLowerCase()}`}
            value={top ? top.u.name : '—'}
            icon={IconTrophy}
            loading={d.loading}
            hint={top ? `${top.p.bills} bills · ${inr(top.p.payout)}` : 'No bills yet'}
          />
        </SimpleGrid>

        <Card>
          <Stack gap="sm">
            <Chip.Group value={role} onChange={setRole}>
              <Group gap={6}>
                <Chip value="all" size="sm">All ({inBranch.length})</Chip>
                {Object.entries(ROLE_LABEL).map(([value, label]) => (
                  <Chip key={value} value={value} size="sm" color={ROLE_COLORS[value]}>
                    {label} ({roleCount(value)})
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
            <Group gap="sm" wrap="wrap">
              <TextInput style={{ flex: 1, minWidth: 220 }} placeholder="Search name, username, code or designation" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
              <SegmentedControl value={period} onChange={setPeriod} data={Object.entries(PERF_PERIODS).map(([value, p]) => ({ value, label: p.label }))} />
            </Group>
          </Stack>
        </Card>

        <SectionCard title={`${rows.length} employee(s)`} icon={IconUsersGroup} padding={0}>
          <DataTable
            loading={d.loading}
            rows={rows}
            minWidth={1080}
            initialSort={{ key: 'name', dir: 'asc' }}
            onRowClick={(u) => setViewing(u.id)}
            empty={<Empty icon={IconUsersGroup} title="No users match" />}
            columns={[
              {
                key: 'name',
                header: 'Name',
                mobile: 'title',
                sort: (u) => u.name,
                render: (u) => (
                  <Group gap="sm" wrap="nowrap">
                    <Avatar radius="xl" size={34} color={ROLE_COLORS[roleOf(u)]}>{initials(u.name)}</Avatar>
                    <div>
                      <Text size="sm" fw={500}>{u.name}{u.id === user.id && <Text span size="xs" c="dimmed"> (you)</Text>}</Text>
                      <Text size="xs" c="dimmed">@{u.username}{u.designation ? ` · ${u.designation}` : ''}</Text>
                    </div>
                  </Group>
                ),
              },
              { key: 'role', header: 'Role', sort: (u) => roleOf(u), render: (u) => <Badge color={ROLE_COLORS[roleOf(u)]}>{ROLE_LABEL[roleOf(u)]}</Badge> },
              { key: 'branch', header: 'Branch', sort: (u) => branchById[u.branchId]?.name ?? '', render: (u) => (u.branchId ? branchById[u.branchId]?.name : <Text size="sm" c="dimmed">Head office</Text>) },
              {
                key: 'joined',
                header: 'Joined',
                sort: (u) => u.joinDate ?? '',
                render: (u) =>
                  u.joinDate ? (
                    <div>
                      <Text size="sm">{fmtDate(u.joinDate)}</Text>
                      <Text size="xs" c="dimmed">{tenure(u.joinDate)}</Text>
                    </div>
                  ) : '—',
              },
              { key: 'salary', header: 'Salary / mo', align: 'right', sort: (u) => Number(u.monthlySalary) || 0, render: (u) => (u.monthlySalary != null ? <span className="num">{inr(u.monthlySalary)}</span> : '—') },
              {
                key: 'bills',
                header: `Bills · ${PERF_PERIODS[period].label}`,
                align: 'right',
                sort: (u) => perf[u.id]?.payout ?? 0,
                render: (u) => {
                  const p = perf[u.id];
                  if (!p || (!p.bills && !p.walkIns)) return <Text size="sm" c="dimmed">—</Text>;
                  return (
                    <div>
                      <Text size="sm" fw={600} className="num">{p.bills} · {inr(p.payout)}</Text>
                      <Text size="xs" c="dimmed">{p.walkIns} walk-ins{p.conversion != null ? ` · ${p.conversion}% conv.` : ''}</Text>
                    </div>
                  );
                },
              },
              { key: 'rating', header: 'Rating', sort: (u) => u.performanceRating ?? 0, render: (u) => (u.performanceRating ? <Rating value={u.performanceRating} readOnly size="xs" /> : <Text size="sm" c="dimmed">—</Text>) },
              { key: 'status', header: 'Status', mobile: 'badge', render: (u) => <Badge color={u.active ? 'green' : 'gray'}>{u.active ? 'Active' : 'Inactive'}</Badge> },
              {
                key: 'actions',
                header: '',
                align: 'right',
                render: (u) => (
                  <Menu position="bottom-end">
                    <Menu.Target>
                      <ActionIcon variant="default" aria-label="User actions" onClick={(e) => e.stopPropagation()}><IconDots size={16} /></ActionIcon>
                    </Menu.Target>
                    <Menu.Dropdown onClick={(e) => e.stopPropagation()}>
                      <Menu.Item leftSection={<IconEdit size={16} />} onClick={() => setEditing(u)}>Edit / reset password</Menu.Item>
                      {u.id !== user.id && (
                        <Menu.Item
                          color={u.active ? 'red' : 'green'}
                          leftSection={u.active ? <IconUserOff size={16} /> : <IconUserCheck size={16} />}
                          onClick={() =>
                            modals.openConfirmModal({
                              title: u.active ? `Deactivate ${u.name}?` : `Reactivate ${u.name}?`,
                              children: <Text size="sm">{u.active ? 'They will be signed out and cannot sign in again until reactivated.' : 'They will be able to sign in again.'}</Text>,
                              labels: { confirm: u.active ? 'Deactivate' : 'Reactivate', cancel: 'Cancel' },
                              confirmProps: { color: u.active ? 'red' : 'green' },
                              onConfirm: () => toggle.run(u.id, !u.active, user),
                            })
                          }
                        >
                          {u.active ? 'Deactivate' : 'Reactivate'}
                        </Menu.Item>
                      )}
                    </Menu.Dropdown>
                  </Menu>
                ),
              },
            ]}
          />
        </SectionCard>
      </Stack>

      <UserDrawer
        u={viewingUser}
        perf={(viewingUser && perf[viewingUser.id]) || {}}
        period={period}
        branchById={branchById}
        gstOnly={gstOnly}
        onClose={() => setViewing(null)}
        onEdit={() => { setEditing(viewingUser); setViewing(null); }}
      />

      {editing && <UserModal existing={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </>
  );
}
