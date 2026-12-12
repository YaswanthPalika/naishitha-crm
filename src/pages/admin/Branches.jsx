import { useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Checkbox, Divider, Group, Menu, PasswordInput, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { modals } from '@mantine/modals';
import { IconBuildingStore, IconDots, IconEdit, IconEye, IconPlayerPause, IconPlayerPlay, IconPlus } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext';
import { useAction, useData } from '../../data/hooks';
import { createBranch, setBranchActive, updateBranch } from '../../data/services';
import { billsFor, isToday, hiddenBillNos, registerView } from '../../data/selectors';
import { fmtDate, fyYear, inr, todayKey } from '../../lib/format';
import { isGstin, isMobile, mobileDigits } from '../../lib/validators';
import { DataTable } from '../../components/DataTable';
import { Empty, FormModal, PageHeader, SectionCard } from '../../components/ui';

function suggestCode(branches) {
  const max = branches.map((b) => parseInt(b.code.replace(/\D/g, ''), 10)).filter(Number.isFinite).reduce((m, n) => Math.max(m, n), 0);
  return `NSG${String(max + 1).padStart(2, '0')}`;
}

function BranchModal({ branch, onClose }) {
  const { user } = useAuth();
  const { branches } = useData('branches');
  const create = useAction(createBranch, { success: (b) => `${b.name} branch created` });
  const update = useAction(updateBranch, { success: 'Branch updated' });
  const form = useForm({
    initialValues: {
      code: branch?.code ?? suggestCode(branches),
      shortCode: branch?.shortCode ?? '',
      name: branch?.name ?? '',
      address: branch?.address ?? '',
      city: branch?.city ?? '',
      state: branch?.state ?? 'Andhra Pradesh',
      gstin: branch?.gstin ?? '',
      phone: branch?.phone ?? '',
      withManager: !branch,
      managerName: '',
      managerUsername: '',
      managerPassword: '',
      managerPhone: '',
    },
    validate: {
      code: (v) => (/^[A-Z0-9]{3,8}$/.test(v) ? null : '3–8 capital letters or digits'),
      shortCode: (v) => (!/^[A-Z]{3}$/.test(v) ? 'Exactly 3 letters, e.g. PND' : branches.some((b) => b.shortCode === v && b.id !== branch?.id) ? 'Already used by another branch' : null),
      name: (v) => (v.trim() ? null : 'Required'),
      city: (v) => (v.trim() ? null : 'Required'),
      gstin: (v) => (!v || isGstin(v) ? null : 'Not a valid GSTIN'),
      managerName: (v, a) => (a.withManager && !v.trim() ? 'Required' : null),
      managerUsername: (v, a) => (a.withManager && !/^[a-z0-9._-]{3,30}$/.test(v) ? '3–30 lowercase letters, digits, . _ -' : null),
      managerPassword: (v, a) => (a.withManager && v.length < 8 ? 'At least 8 characters' : null),
      managerPhone: (v, a) => (a.withManager && v && !isMobile(v) ? 'Not a valid mobile' : null),
    },
  });

  return (
    <FormModal onClose={onClose} title={branch ? `Edit ${branch.name}` : 'Add branch'}>
      <form
        onSubmit={form.onSubmit(async (v) => {
          const data = { code: v.code, shortCode: v.shortCode, name: v.name, address: v.address, city: v.city, state: v.state, gstin: v.gstin, phone: v.phone };
          const ok = branch
            ? await update.run(branch.id, data, user)
            : await create.run({ ...data, manager: v.withManager ? { name: v.managerName, username: v.managerUsername, password: v.managerPassword, phone: v.managerPhone } : null }, user);
          if (ok) onClose();
        })}
      >
        <Stack>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Branch name" withAsterisk placeholder="e.g. Anakapalli" {...form.getInputProps('name')} />
            <TextInput
              label="Short name"
              withAsterisk
              placeholder="e.g. PND"
              maxLength={3}
              description={`In bill numbers: NSG/${form.values.shortCode || 'PND'}${fyYear()}/01`}
              {...form.getInputProps('shortCode')}
              onChange={(e) => form.setFieldValue('shortCode', e.currentTarget.value.replace(/[^a-zA-Z]/g, '').toUpperCase())}
            />
            <TextInput
              label="Branch code"
              withAsterisk
              description="Used in estimate numbers"
              {...form.getInputProps('code')}
              onChange={(e) => form.setFieldValue('code', e.currentTarget.value.toUpperCase())}
            />
            <TextInput label="City" withAsterisk {...form.getInputProps('city')} />
            <TextInput label="State" {...form.getInputProps('state')} />
            <TextInput
              label="GSTIN"
              placeholder="Branch GSTIN (if registered)"
              maxLength={15}
              {...form.getInputProps('gstin')}
              onChange={(e) => form.setFieldValue('gstin', e.currentTarget.value.toUpperCase())}
            />
            <TextInput label="Phone" {...form.getInputProps('phone')} />
          </SimpleGrid>
          <TextInput label="Address" {...form.getInputProps('address')} />
          {branch?.shortCode && branch.shortCode !== form.values.shortCode && (
            <Text size="xs" c="orange">The short name can only change while this branch has no bills.</Text>
          )}

          {!branch && (
            <>
              <Divider />
              <Checkbox label="Also create a branch manager login" {...form.getInputProps('withManager', { type: 'checkbox' })} />
              {form.values.withManager && (
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput label="Manager name" withAsterisk {...form.getInputProps('managerName')} />
                  <TextInput label="Mobile" {...form.getInputProps('managerPhone')} onChange={(e) => form.setFieldValue('managerPhone', mobileDigits(e.currentTarget.value))} />
                  <TextInput label="Username" withAsterisk {...form.getInputProps('managerUsername')} onChange={(e) => form.setFieldValue('managerUsername', e.currentTarget.value.toLowerCase())} />
                  <PasswordInput label="Temporary password" withAsterisk {...form.getInputProps('managerPassword')} />
                </SimpleGrid>
              )}
            </>
          )}

          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={create.loading || update.loading}>{branch ? 'Save' : 'Create branch'}</Button>
          </Group>
        </Stack>
      </form>
    </FormModal>
  );
}

export default function Branches() {
  const { user, setScope, gstOnly } = useAuth();
  const d = useData('branches', 'users', 'customers', 'transactions', 'registers', 'cash');
  const toggle = useAction(setBranchActive, { success: (b) => `${b.name} is now ${b.active ? 'active' : 'inactive'}` });
  const [editing, setEditing] = useState(null);

  const stats = useMemo(() => {
    const m = {};
    for (const b of d.branches) {
      const txns = billsFor(d.transactions, gstOnly).filter((t) => t.branchId === b.id && t.status === 'paid');
      m[b.id] = {
        managers: d.users.filter((u) => u.branchId === b.id && u.role === 'manager' && u.active).map((u) => u.name),
        staff: d.users.filter((u) => u.branchId === b.id && u.active).length,
        customers: d.customers.filter((c) => c.branchId === b.id).length,
        today: txns.filter((t) => isToday(t.createdAt)).reduce((s, t) => s + t.amount, 0),
        gold: txns.reduce((s, t) => s + (t.netWeight || 0), 0),
        cash: registerView(d.registers, d.cash, b.id, todayKey(), hiddenBillNos(d.transactions, gstOnly)).balance,
      };
    }
    return m;
  }, [d, gstOnly]);

  return (
    <>
      <PageHeader
        title="Branches"
        subtitle="Add branches, assign managers and see each branch at a glance."
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setEditing({})}>Add branch</Button>}
      />

      <SectionCard title={`${d.branches.length} branch(es)`} icon={IconBuildingStore} padding={0}>
        <DataTable
          loading={d.loading}
          rows={d.branches}
          minWidth={1180}
          initialSort={{ key: 'code', dir: 'asc' }}
          empty={<Empty icon={IconBuildingStore} title="No branches yet" />}
          columns={[
            { key: 'code', header: 'Code', mobile: false, sort: (b) => b.code, render: (b) => <><Text className="mono" fw={600}>{b.code}</Text><Text size="xs" c="dimmed" className="mono">{b.shortCode ?? '—'}</Text></> },
            {
              key: 'name',
              header: 'Branch',
              mobile: 'title',
              sort: (b) => b.name,
              render: (b) => (
                <>
                  <Text size="sm" fw={500}>{b.name} <Text span size="xs" c="dimmed" className="mono">{b.shortCode ?? b.code}</Text></Text>
                  <Text size="xs" c="dimmed">{[b.city, b.state].filter(Boolean).join(', ')}</Text>
                </>
              ),
            },
            { key: 'gstin', header: 'GSTIN', render: (b) => (b.gstin ? <Text size="sm" className="mono">{b.gstin}</Text> : <Badge color="yellow" variant="light">Not set</Badge>) },
            { key: 'manager', header: 'Manager(s)', render: (b) => (stats[b.id]?.managers.length ? stats[b.id].managers.join(', ') : <Text size="sm" c="orange">No manager</Text>) },
            { key: 'staff', header: 'Users', align: 'right', render: (b) => stats[b.id]?.staff },
            { key: 'gold', header: 'Gold purchased', align: 'right', sort: (b) => stats[b.id]?.gold, render: (b) => <span className="num">{(stats[b.id]?.gold ?? 0).toFixed(3)} g</span> },
            { key: 'customers', header: 'Customers', align: 'right', sort: (b) => stats[b.id]?.customers, render: (b) => stats[b.id]?.customers },
            { key: 'today', header: 'Payout today', align: 'right', sort: (b) => stats[b.id]?.today, render: (b) => <span className="num">{inr(stats[b.id]?.today)}</span> },
            { key: 'cash', header: 'Cash in register', align: 'right', render: (b) => <span className="num">{inr(stats[b.id]?.cash)}</span> },
            { key: 'since', header: 'Since', mobile: false, render: (b) => fmtDate(b.createdAt) },
            { key: 'status', header: 'Status', mobile: 'badge', render: (b) => <Badge color={b.active ? 'green' : 'gray'}>{b.active ? 'Active' : 'Inactive'}</Badge> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (b) => (
                <Menu position="bottom-end">
                  <Menu.Target>
                    <ActionIcon variant="default" aria-label="Branch actions"><IconDots size={16} /></ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item leftSection={<IconEye size={16} />} onClick={() => setScope(b.id)}>Switch to this branch</Menu.Item>
                    <Menu.Item leftSection={<IconEdit size={16} />} onClick={() => setEditing(b)}>Edit details</Menu.Item>
                    <Menu.Item
                      color={b.active ? 'red' : 'green'}
                      leftSection={b.active ? <IconPlayerPause size={16} /> : <IconPlayerPlay size={16} />}
                      onClick={() =>
                        modals.openConfirmModal({
                          title: b.active ? `Deactivate ${b.name}?` : `Reactivate ${b.name}?`,
                          children: (
                            <Text size="sm">
                              {b.active
                                ? 'Users of this branch will not be able to sign in, and no new records can be created for it. All history is kept.'
                                : 'The branch and its users will be able to work again.'}
                            </Text>
                          ),
                          labels: { confirm: b.active ? 'Deactivate' : 'Reactivate', cancel: 'Cancel' },
                          confirmProps: { color: b.active ? 'red' : 'green' },
                          onConfirm: () => toggle.run(b.id, !b.active, user),
                        })
                      }
                    >
                      {b.active ? 'Deactivate' : 'Reactivate'}
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              ),
            },
          ]}
        />
      </SectionCard>

      {editing && <BranchModal branch={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </>
  );
}
