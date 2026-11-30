import { useMemo, useState } from 'react';
import { ActionIcon, Avatar, Badge, Button, Card, Chip, Group, Menu, PasswordInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { modals } from '@mantine/modals';
import { IconDots, IconEdit, IconPlus, IconSearch, IconUserCheck, IconUserOff, IconUsersGroup } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { createUser, setUserActive, updateUser } from '../../data/services';
import { initials, fmtDate, fmtDateTime } from '../../lib/format';
import { digits, isMobile } from '../../lib/validators';
import { ROLE_LABEL, roleOf } from '../../config';
import { BranchSelect } from '../../components/pickers';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard } from '../../components/ui';

const ROLE_COLORS = { admin: 'gold', gst_admin: 'grape', manager: 'blue', staff: 'gray' };
const headOffice = (role) => role === 'admin' || role === 'gst_admin';

function UserModal({ existing, onClose }) {
  const { user } = useAuth();
  const create = useAction(createUser, { success: (u) => `${u.name} can now sign in as "${u.username}"` });
  const update = useAction(updateUser, { success: 'User updated' });
  const form = useForm({
    initialValues: {
      name: existing?.name ?? '',
      username: existing?.username ?? '',
      password: '',
      role: existing ? roleOf(existing) : 'staff',
      branchId: existing?.branchId ?? null,
      phone: existing?.phone ?? '',
    },
    validate: {
      name: (v) => (v.trim() ? null : 'Required'),
      username: (v) => (/^[a-z0-9._-]{3,30}$/.test(v) ? null : '3–30 lowercase letters, digits, . _ -'),
      password: (v) => (existing && !v ? null : v.length >= 6 ? null : 'At least 6 characters'),
      branchId: (v, a) => (!headOffice(a.role) && !v ? 'Select a branch' : null),
      phone: (v) => (!v || isMobile(v) ? null : 'Not a valid mobile'),
    },
  });

  return (
    <FormModal onClose={onClose} title={existing ? `Edit ${existing.name}` : 'Add user'}>
      <form
        onSubmit={form.onSubmit(async (v) => {
          const ok = existing ? await update.run(existing.id, v, user) : await create.run(v, user);
          if (ok) onClose();
        })}
      >
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Full name" withAsterisk {...form.getInputProps('name')} />
            <TextInput label="Mobile" {...form.getInputProps('phone')} onChange={(e) => form.setFieldValue('phone', digits(e.currentTarget.value))} />
            <TextInput label="Username" withAsterisk {...form.getInputProps('username')} onChange={(e) => form.setFieldValue('username', e.currentTarget.value.toLowerCase())} />
            <PasswordInput
              label={existing ? 'New password' : 'Password'}
              withAsterisk={!existing}
              description={existing ? 'Leave blank to keep the current password' : 'Share this with the user. Only head office can change it later.'}
              {...form.getInputProps('password')}
            />
            <Select
              label="Role"
              data={Object.entries(ROLE_LABEL)
                .filter(([value]) => !(user.gstOnly && value === 'admin'))
                .map(([value, label]) => ({ value, label }))}
              {...form.getInputProps('role')}
              disabled={existing?.id === user.id}
            />
            {!headOffice(form.values.role) && <BranchSelect withAsterisk {...form.getInputProps('branchId')} />}
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            Super admin sees everything across all branches. Admin (GST bills) has the same powers but only sees GST bills. Managers can bill, manage cash and close renewals for their branch. Staff handle walk-ins, estimates, leads and enquiries.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={create.loading || update.loading}>{existing ? 'Save' : 'Create user'}</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>
  );
}

export default function Users() {
  const { user, branchId } = useAuth();
  const d = useData('users', 'branches');
  const toggle = useAction(setUserActive, { success: (u) => `${u.name} is now ${u.active ? 'active' : 'inactive'}` });
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);

  const inBranch = d.users.filter((u) => !branchId || u.branchId === branchId || u.role === 'admin');
  const roleCount = (r) => inBranch.filter((u) => roleOf(u) === r).length;
  const rows = inBranch.filter((u) => {
    if (role !== 'all' && roleOf(u) !== role) return false;
    const t = q.trim().toLowerCase();
    return !t || u.name.toLowerCase().includes(t) || u.username.includes(t);
  });

  return (
    <>
      <PageHeader title="Users" subtitle="Who can sign in, their role and branch." actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({})}>Add user</Button>} />

      <Card mb="lg">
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
          <TextInput placeholder="Search name or username" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        </Stack>
      </Card>

      <SectionCard title={`${rows.length} user(s)`} icon={IconUsersGroup} padding={0}>
        <DataTable
          loading={d.loading}
          rows={rows}
          minWidth={960}
          initialSort={{ key: 'name', dir: 'asc' }}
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
                    <Text size="xs" c="dimmed">@{u.username}</Text>
                  </div>
                </Group>
              ),
            },
            { key: 'role', header: 'Role', sort: (u) => roleOf(u), render: (u) => <Badge color={ROLE_COLORS[roleOf(u)]}>{ROLE_LABEL[roleOf(u)]}</Badge> },
            { key: 'branch', header: 'Branch', sort: (u) => branchById[u.branchId]?.name ?? '', render: (u) => (u.branchId ? branchById[u.branchId]?.name : <Text size="sm" c="dimmed">Head office</Text>) },
            { key: 'phone', header: 'Mobile', render: (u) => u.phone || '—' },
            {
              key: 'login',
              header: 'Last login',
              sort: (u) => u.lastLoginAt ?? '',
              render: (u) => (u.lastLoginAt ? <Text size="sm">{fmtDateTime(u.lastLoginAt)}</Text> : <Text size="sm" c="dimmed">Never</Text>),
            },
            { key: 'since', header: 'Added', mobile: false, render: (u) => fmtDate(u.createdAt) },
            { key: 'status', header: 'Status', mobile: 'badge', render: (u) => <Badge color={u.active ? 'green' : 'gray'}>{u.active ? 'Active' : 'Inactive'}</Badge> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (u) => (
                <Menu position="bottom-end">
                  <Menu.Target>
                    <ActionIcon variant="default" aria-label="User actions"><IconDots size={16} /></ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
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

      {editing && <UserModal existing={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </>
  );
}
