import { useMemo, useState } from 'react';
import { ActionIcon, Avatar, Badge, Button, Card, Group, Menu, Modal, PasswordInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { modals } from '@mantine/modals';
import { IconDots, IconEdit, IconPlus, IconSearch, IconUserCheck, IconUserOff, IconUsersGroup } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { createUser, setUserActive, updateUser } from '../../data/services';
import { initials, fmtDate } from '../../lib/format';
import { digits, isMobile } from '../../lib/validators';
import { ROLE_LABEL } from '../../config';
import { BranchSelect } from '../../components/pickers';
import { DataTable } from '../../components/DataTable';
import { Empty, PageHeader, SectionCard } from '../../components/ui';

const ROLE_COLORS = { admin: 'gold', manager: 'blue', staff: 'gray' };

function UserModal({ existing, onClose }) {
  const { user } = useAuth();
  const create = useAction(createUser, { success: (u) => `${u.name} can now sign in as "${u.username}"` });
  const update = useAction(updateUser, { success: 'User updated' });
  const form = useForm({
    initialValues: {
      name: existing?.name ?? '',
      username: existing?.username ?? '',
      password: '',
      role: existing?.role ?? 'staff',
      branchId: existing?.branchId ?? null,
      phone: existing?.phone ?? '',
    },
    validate: {
      name: (v) => (v.trim() ? null : 'Required'),
      username: (v) => (/^[a-z0-9._-]{3,30}$/.test(v) ? null : '3–30 lowercase letters, digits, . _ -'),
      password: (v) => (existing && !v ? null : v.length >= 6 ? null : 'At least 6 characters'),
      branchId: (v, a) => (a.role !== 'admin' && !v ? 'Select a branch' : null),
      phone: (v) => (!v || isMobile(v) ? null : 'Not a valid mobile'),
    },
  });

  return (
    <Modal opened onClose={onClose} title={existing ? `Edit ${existing.name}` : 'Add user'} size="lg">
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
              data={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))}
              {...form.getInputProps('role')}
              disabled={existing?.id === user.id}
            />
            {form.values.role !== 'admin' && <BranchSelect withAsterisk {...form.getInputProps('branchId')} />}
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            Admins see all branches. Managers can bill, manage cash and close renewals for their branch. Staff handle walk-ins, estimates, leads and enquiries.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={create.loading || update.loading}>{existing ? 'Save' : 'Create user'}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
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

  const rows = d.users.filter((u) => {
    if (branchId && u.branchId !== branchId && u.role !== 'admin') return false;
    if (role !== 'all' && u.role !== role) return false;
    const t = q.trim().toLowerCase();
    return !t || u.name.toLowerCase().includes(t) || u.username.includes(t);
  });

  return (
    <>
      <PageHeader title="Users" subtitle="Who can sign in, their role and branch." actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({})}>Add user</Button>} />

      <Card mb="lg">
        <Group gap="sm">
          <TextInput placeholder="Search name or username" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ flex: 1, minWidth: 220 }} />
          <Select w={200} value={role} onChange={setRole} data={[{ value: 'all', label: 'All roles' }, ...Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))]} />
        </Group>
      </Card>

      <SectionCard title={`${rows.length} user(s)`} icon={IconUsersGroup} padding={0}>
        <DataTable
          loading={d.loading}
          rows={rows}
          minWidth={820}
          initialSort={{ key: 'name', dir: 'asc' }}
          empty={<Empty icon={IconUsersGroup} title="No users match" />}
          columns={[
            {
              key: 'name',
              header: 'Name',
              sort: (u) => u.name,
              render: (u) => (
                <Group gap="sm" wrap="nowrap">
                  <Avatar radius="xl" size={34} color={ROLE_COLORS[u.role]}>{initials(u.name)}</Avatar>
                  <div>
                    <Text size="sm" fw={500}>{u.name}{u.id === user.id && <Text span size="xs" c="dimmed"> (you)</Text>}</Text>
                    <Text size="xs" c="dimmed">@{u.username}</Text>
                  </div>
                </Group>
              ),
            },
            { key: 'role', header: 'Role', sort: (u) => u.role, render: (u) => <Badge color={ROLE_COLORS[u.role]}>{ROLE_LABEL[u.role]}</Badge> },
            { key: 'branch', header: 'Branch', sort: (u) => branchById[u.branchId]?.name ?? '', render: (u) => (u.branchId ? branchById[u.branchId]?.name : <Text size="sm" c="dimmed">Head office</Text>) },
            { key: 'phone', header: 'Mobile', render: (u) => u.phone || '—' },
            { key: 'since', header: 'Added', render: (u) => fmtDate(u.createdAt) },
            { key: 'status', header: 'Status', render: (u) => <Badge color={u.active ? 'green' : 'gray'}>{u.active ? 'Active' : 'Inactive'}</Badge> },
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
