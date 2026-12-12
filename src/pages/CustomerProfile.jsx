import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ActionIcon, Alert, Anchor, Avatar, Badge, Button, Card, Divider, Grid, Group, Menu, Modal, Select, SegmentedControl, SimpleGrid,
  Stack, Tabs, Text, TextInput, Title, Tooltip,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { modals } from '@mantine/modals';
import {
  IconBuildingBank, IconBuildingStore, IconDots, IconEdit, IconFileInvoice, IconId, IconMapPin, IconMessageQuestion,
  IconLock, IconPhone, IconPrinter, IconReceipt2, IconRefresh, IconUser, IconUserCheck, IconUserOff, IconUsers, IconWalk,
  IconBan, IconShieldCheck,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useAction, useData } from '../data/hooks';
import { blacklistCustomer, removeFromBlacklist, setCustomerStatus, updateCustomer } from '../data/services';
import { isGstBill, isToday, isTodayCustomer, kycComplete } from '../data/selectors';
import { fmtDate, fmtDateTime, grams, initials, inr, maskAccount } from '../lib/format';
import { digits, isGstin, isIfsc, isMobile, isPan, mobileDigits } from '../lib/validators';
import { ESTIMATE_STATUS, ID_TYPES, LEAD_SOURCES, PAYOUT_MODES, RELATIONS, RENEWAL_STATUS, TXN_TYPES, idTypeLabel, payoutLabel } from '../config';
import { DataTable } from '../components/DataTable';
import { Empty, FormModal, InfoRow, PageHeader, SectionCard, StatCard, StatusBadge } from '../components/ui';

function EditCustomerModal({ customer, opened, onClose }) {
  const { user } = useAuth();
  const save = useAction(updateCustomer, { success: 'Customer updated' });
  const form = useForm({
    initialValues: {
      name: customer.name,
      mobile: customer.mobile,
      altMobile: customer.altMobile,
      area: customer.area,
      city: customer.city,
      state: customer.state,
      leadSource: customer.leadSource || null,
      payoutMode: customer.payoutMode,
      idType: customer.idType,
      idNumber: customer.idNumber,
      pan: customer.pan,
      aadhaarLast4: customer.aadhaarLast4,
      gstin: customer.gstin,
      nomineeName: customer.nominee?.name ?? '',
      nomineeRelation: customer.nominee?.relation || null,
      nomineePhone: customer.nominee?.phone ?? '',
      bankHolder: customer.bank?.holder ?? '',
      bankName: customer.bank?.bankName ?? '',
      accountNo: customer.bank?.accountNo ?? '',
      ifsc: customer.bank?.ifsc ?? '',
    },
    validate: {
      name: (v) => (v.trim().length >= 2 ? null : 'Required'),
      mobile: (v) => (isMobile(v) ? null : 'Not a valid mobile'),
      altMobile: (v, a) => (!v ? null : !isMobile(v) ? 'Not a valid mobile' : v === a.mobile ? 'Must differ from mobile' : null),
      pan: (v) => (!v || isPan(v) ? null : 'Format ABCDE1234F'),
      gstin: (v) => (!v || isGstin(v) ? null : 'Invalid GSTIN'),
      nomineePhone: (v) => (!v || isMobile(v) ? null : 'Not a valid mobile'),
      accountNo: (v) => (!v || /^\d{9,18}$/.test(v) ? null : '9–18 digits'),
      ifsc: (v, a) => (!a.accountNo ? null : isIfsc(v) ? null : 'Format SBIN0001234'),
      bankName: (v, a) => (!a.accountNo || v.trim() ? null : 'Required'),
      bankHolder: (v, a) => (!a.accountNo || v.trim() ? null : 'Required'),
    },
  });
  const upper = (k) => ({ ...form.getInputProps(k), onChange: (e) => form.setFieldValue(k, e.currentTarget.value.toUpperCase()) });
  const num = (k, max) => ({ ...form.getInputProps(k), onChange: (e) => form.setFieldValue(k, digits(e.currentTarget.value, max)) });
  const mob = (k) => ({ ...form.getInputProps(k), inputMode: 'numeric', onChange: (e) => form.setFieldValue(k, mobileDigits(e.currentTarget.value)) });

  return (
    <Modal opened={opened} onClose={onClose} title="Edit customer" size="xl">
      <form
        onSubmit={form.onSubmit(async (v) => {
          const ok = await save.run(
            customer.id,
            {
              name: v.name, mobile: v.mobile, altMobile: v.altMobile, area: v.area, city: v.city, state: v.state,
              leadSource: v.leadSource, payoutMode: v.payoutMode, idType: v.idType, idNumber: v.idNumber, pan: v.pan,
              aadhaarLast4: v.aadhaarLast4, gstin: v.gstin,
              nominee: { name: v.nomineeName, relation: v.nomineeRelation, phone: v.nomineePhone },
              bank: { holder: v.bankHolder, bankName: v.bankName, accountNo: v.accountNo, ifsc: v.ifsc },
            },
            user,
          );
          if (ok) onClose();
        })}
      >
        <Stack>
          <Text fw={600} size="sm">Personal</Text>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <TextInput label="Full name" withAsterisk {...form.getInputProps('name')} />
            <TextInput label="Mobile" withAsterisk {...mob('mobile')} />
            <TextInput label="Alternate mobile" {...mob('altMobile')} />
            <TextInput label="Area" {...form.getInputProps('area')} />
            <TextInput label="City" {...form.getInputProps('city')} />
            <TextInput label="State" {...form.getInputProps('state')} />
            <Select label="Lead source" data={LEAD_SOURCES} {...form.getInputProps('leadSource')} />
          </SimpleGrid>
          <div>
            <Text size="sm" fw={500} mb={4}>Preferred payout</Text>
            <SegmentedControl data={PAYOUT_MODES} {...form.getInputProps('payoutMode')} />
          </div>
          <Divider />
          <Text fw={600} size="sm">KYC</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Select label="ID type" data={ID_TYPES} clearable allowDeselect {...form.getInputProps('idType')} />
            <TextInput label="ID number" {...upper('idNumber')} />
            <TextInput label="PAN" maxLength={10} {...upper('pan')} />
            <TextInput label="GSTIN" maxLength={15} {...upper('gstin')} />
          </SimpleGrid>
          <Divider />
          <Text fw={600} size="sm">Nominee</Text>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <TextInput label="Name" {...form.getInputProps('nomineeName')} />
            <Select label="Relationship" data={RELATIONS} clearable allowDeselect {...form.getInputProps('nomineeRelation')} />
            <TextInput label="Mobile" {...mob('nomineePhone')} />
          </SimpleGrid>
          <Divider />
          <Text fw={600} size="sm">Bank account</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Account holder" {...form.getInputProps('bankHolder')} />
            <TextInput label="Bank name" {...form.getInputProps('bankName')} />
            <TextInput label="Account number" {...num('accountNo', 18)} />
            <TextInput label="IFSC" maxLength={11} {...upper('ifsc')} />
          </SimpleGrid>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={save.loading}>Save changes</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

// Renewals are switched off for now (the page is kept but hidden). Set to true to show the tab again.
const SHOW_RENEWALS = false;

export default function CustomerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can, gstOnly, isAdmin } = useAuth();
  const superAdmin = isAdmin && !gstOnly; // margin is super admin only
  const history = can('history.view');
  // Branch users only see today's activity; full history is head office only.
  const visible = (row) => history || isToday(row.createdAt);
  const d = useData('customers', 'transactions', 'estimates', 'visits', 'enquiries', 'renewals', 'branches');
  const toggle = useAction(setCustomerStatus, { success: (c) => `${c.name} is now ${c.status}` });
  const block = useAction(blacklistCustomer, { success: (c) => `${c.name} has been blacklisted` });
  const unblock = useAction(removeFromBlacklist, { success: (c) => `${c.name} removed from the blacklist` });
  const [blacklisting, setBlacklisting] = useState(false);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);

  const c = d.customers.find((x) => x.id === id);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);
  // The GST admin sees the customer's GST bills only, nothing else.
  const txns = d.transactions.filter((t) => t.customerId === id && visible(t) && (!gstOnly || isGstBill(t)));
  const paid = txns.filter((t) => t.status === 'paid');
  const ests = d.estimates.filter((e) => e.customerId === id && visible(e));
  const visits = d.visits.filter((v) => v.customerId === id && visible(v));
  const enquiries = d.enquiries.filter((e) => e.customerId === id && visible(e));
  const renewals = d.renewals.filter((r) => r.customerId === id && visible(r));

  if (d.loading) return null;
  if (!c) {
    return (
      <Empty icon={IconUser} title="Customer not found">
        <Button component={Link} to="/customers" mt="md">Back to customers</Button>
      </Empty>
    );
  }
  if ((!history && !isTodayCustomer(c)) || (gstOnly && !txns.length)) {
    return (
      <Empty
        icon={IconLock}
        title="Customer history is available to head office only"
        description="Branch users can see customers who registered or visited today. If this customer is at the counter, log their walk-in to continue."
      >
        <Group justify="center" mt="md">
          <Button variant="default" component={Link} to="/customers">Back to customers</Button>
          <Button leftSection={<IconWalk size={16} />} onClick={() => navigate(`/walk-in?mobile=${c.mobile}`)} disabled={c.status !== 'active'}>
            Log walk-in
          </Button>
        </Group>
      </Empty>
    );
  }

  return (
    <>
      <PageHeader crumbs={[{ label: 'Customers', to: '/customers' }, { label: c.name }]} title="Customer profile" />

      <Stack gap="lg">
        <Card>
          <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
            <Group gap="lg" wrap="nowrap" align="flex-start">
              <Avatar size={72} radius="xl" color="gold" fz={26}>{initials(c.name)}</Avatar>
              <div>
                <Group gap="xs">
                  <Title order={3}>{c.name}</Title>
                  <Badge color={c.status === 'active' ? 'green' : 'gray'}>{c.status === 'active' ? 'Active' : 'Inactive'}</Badge>
                  {kycComplete(c) ? <Badge color="green" variant="outline">KYC complete</Badge> : <Badge color="orange" variant="outline">KYC pending</Badge>}
                  {c.blacklisted && <Badge color="red" variant="filled" leftSection={<IconBan size={12} />}>Blacklisted</Badge>}
                </Group>
                <Text size="sm" c="dimmed" className="mono" mt={2}>{c.code}</Text>
                <Group gap="lg" mt="xs" wrap="wrap">
                  <Group gap={6}>
                    <IconPhone size={15} />
                    <Anchor href={`tel:${c.mobile}`} size="sm">{c.mobile}</Anchor>
                    {c.altMobile && <Text size="sm" c="dimmed">/ {c.altMobile}</Text>}
                  </Group>
                  <Group gap={6}>
                    <IconMapPin size={15} />
                    <Text size="sm">{[c.area, c.city].filter(Boolean).join(', ') || '—'}</Text>
                  </Group>
                  <Group gap={6}>
                    <IconBuildingStore size={15} />
                    <Text size="sm">{branchById[c.branchId]?.name} branch</Text>
                  </Group>
                </Group>
              </div>
            </Group>
            <Group gap="xs">
              <Button variant="default" leftSection={<IconWalk size={16} />} onClick={() => navigate(`/walk-in?mobile=${c.mobile}`)} disabled={c.status !== 'active'}>
                Walk-in
              </Button>
              <Button leftSection={<IconFileInvoice size={16} />} onClick={() => navigate(`/estimates?customer=${c.id}&branch=${c.branchId}`)} disabled={c.status !== 'active' || c.blacklisted}>
                New estimate
              </Button>
              <Menu position="bottom-end" shadow="md">
                <Menu.Target>
                  <ActionIcon variant="default" size="lg" aria-label="More actions">
                    <IconDots size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item leftSection={<IconEdit size={16} />} onClick={() => setEditing(true)}>
                    Edit details
                  </Menu.Item>
                  {can('branches.manage') &&
                    (c.blacklisted ? (
                      <Menu.Item
                        color="green"
                        leftSection={<IconShieldCheck size={16} />}
                        onClick={() =>
                          modals.openConfirmModal({
                            title: 'Remove from blacklist?',
                            children: <Text size="sm">{c.name} will be able to sell gold again.</Text>,
                            labels: { confirm: 'Remove', cancel: 'Cancel' },
                            confirmProps: { color: 'green' },
                            onConfirm: () => unblock.run(c.id, user),
                          })
                        }
                      >
                        Remove from blacklist
                      </Menu.Item>
                    ) : (
                      <Menu.Item color="red" leftSection={<IconBan size={16} />} onClick={() => { setReason(''); setBlacklisting(true); }}>
                        Blacklist customer
                      </Menu.Item>
                    ))}
                  {can('customer.status') && (
                    <Menu.Item
                      color={c.status === 'active' ? 'red' : 'green'}
                      leftSection={c.status === 'active' ? <IconUserOff size={16} /> : <IconUserCheck size={16} />}
                      onClick={() =>
                        modals.openConfirmModal({
                          title: c.status === 'active' ? 'Deactivate customer?' : 'Reactivate customer?',
                          children: (
                            <Text size="sm">
                              {c.status === 'active'
                                ? 'Inactive customers cannot get new estimates or bills. Their history is kept.'
                                : 'The customer will be able to transact again.'}
                            </Text>
                          ),
                          labels: { confirm: c.status === 'active' ? 'Deactivate' : 'Reactivate', cancel: 'Cancel' },
                          confirmProps: { color: c.status === 'active' ? 'red' : 'green' },
                          onConfirm: () => toggle.run(c.id, c.status === 'active' ? 'inactive' : 'active', user),
                        })
                      }
                    >
                      {c.status === 'active' ? 'Deactivate' : 'Reactivate'}
                    </Menu.Item>
                  )}
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Group>
          {c.blacklisted && (
            <Alert color="red" icon={<IconBan size={18} />} mt="md" title="Blacklisted customer">
              {c.blacklistReason || 'No reason given.'}
              {c.blacklistedAt && <Text size="xs" c="dimmed" mt={4}>Since {fmtDateTime(c.blacklistedAt)}. Sales and estimates are blocked.</Text>}
            </Alert>
          )}
        </Card>

        <SimpleGrid cols={{ base: 2, md: 4 }}>
          <StatCard label={history ? 'Bills' : 'Bills today'} value={paid.length} icon={IconReceipt2} color="teal" />
          <StatCard label={history ? 'Gold sold' : 'Gold sold today'} value={grams(paid.reduce((s, t) => s + t.netWeight, 0))} icon={IconFileInvoice} />
          <StatCard label={history ? 'Total payout' : 'Payout today'} value={inr(paid.reduce((s, t) => s + t.amount, 0))} icon={IconBuildingBank} color="green" />
          <StatCard label={history ? 'Visits' : 'Visits today'} value={visits.length} hint={history ? `Customer since ${fmtDate(c.createdAt)}` : undefined} icon={IconWalk} color="blue" />
        </SimpleGrid>

        <Tabs defaultValue="overview" keepMounted={false}>
          <Tabs.List mb="md" style={{ flexWrap: 'nowrap', overflowX: 'auto' }}>
            <Tabs.Tab value="overview" leftSection={<IconUser size={16} />}>Overview</Tabs.Tab>
            <Tabs.Tab value="bills" leftSection={<IconReceipt2 size={16} />} rightSection={<Badge size="xs" variant="filled" color="gray">{txns.length}</Badge>}>Bills</Tabs.Tab>
            {<Tabs.Tab value="estimates" leftSection={<IconFileInvoice size={16} />} rightSection={<Badge size="xs" variant="filled" color="gray">{ests.length}</Badge>}>Estimates</Tabs.Tab>}
            {<Tabs.Tab value="visits" leftSection={<IconMessageQuestion size={16} />} rightSection={<Badge size="xs" variant="filled" color="gray">{visits.length + enquiries.length}</Badge>}>Visits & enquiries</Tabs.Tab>}
            {SHOW_RENEWALS && renewals.length > 0 && <Tabs.Tab value="renewals" leftSection={<IconRefresh size={16} />}>Renewals</Tabs.Tab>}
          </Tabs.List>

          <Tabs.Panel value="overview">
            <Grid gutter="lg">
              <Grid.Col span={{ base: 12, md: 6 }}>
                <SectionCard title="Basic information" icon={IconUser} actions={<Button size="xs" variant="subtle" onClick={() => setEditing(true)}>Edit</Button>}>
                  <InfoRow label="Full name">{c.name}</InfoRow>
                  <InfoRow label="Mobile">{c.mobile}</InfoRow>
                  <InfoRow label="Alternate mobile">{c.altMobile}</InfoRow>
                  <InfoRow label="Area">{c.area}</InfoRow>
                  <InfoRow label="City">{c.city}</InfoRow>
                  <InfoRow label="State">{c.state}</InfoRow>
                  <InfoRow label="Lead source">{c.leadSource}</InfoRow>
                  <InfoRow label="Preferred payout">{payoutLabel(c.payoutMode)}</InfoRow>
                  <InfoRow label="Customer since">{fmtDate(c.createdAt)}</InfoRow>
                </SectionCard>
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <Stack gap="lg">
                  <SectionCard title="KYC" icon={IconId}>
                    <InfoRow label="ID type">{c.idType ? idTypeLabel(c.idType) : ''}</InfoRow>
                    <InfoRow label="ID number">{c.idNumber}</InfoRow>
                    <InfoRow label="PAN">{c.pan}</InfoRow>
                    <InfoRow label="GSTIN">{c.gstin}</InfoRow>
                  </SectionCard>
                  <SectionCard title="Bank account" icon={IconBuildingBank}>
                    {c.bank ? (
                      <>
                        <InfoRow label="Account holder">{c.bank.holder}</InfoRow>
                        <InfoRow label="Bank">{c.bank.bankName}</InfoRow>
                        <InfoRow label="Account">{maskAccount(c.bank.accountNo)}</InfoRow>
                        <InfoRow label="IFSC">{c.bank.ifsc}</InfoRow>
                      </>
                    ) : (
                      <Text size="sm" c="dimmed">No bank details on file. They are collected at billing for account payouts.</Text>
                    )}
                  </SectionCard>
                  <SectionCard title="Nominee" icon={IconUsers}>
                    {c.nominee ? (
                      <>
                        <InfoRow label="Name">{c.nominee.name}</InfoRow>
                        <InfoRow label="Relationship">{c.nominee.relation}</InfoRow>
                        <InfoRow label="Mobile">{c.nominee.phone}</InfoRow>
                      </>
                    ) : (
                      <Text size="sm" c="dimmed">No nominee added.</Text>
                    )}
                  </SectionCard>
                </Stack>
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="bills">
            <Card padding={0}>
              <DataTable
                rows={txns}
                minWidth={760}
                initialSort={{ key: 'date', dir: 'desc' }}
                empty={<Empty icon={IconReceipt2} title={history ? 'No bills yet' : 'No bills today'} />}
                columns={[
                  { key: 'bill', header: 'Bill #', mobile: 'title', sort: (t) => t.billNo, render: (t) => <Text className="mono">{t.billNo}</Text> },
                  { key: 'date', header: 'Date', sort: (t) => t.createdAt, render: (t) => fmtDateTime(t.createdAt) },
                  { key: 'branch', header: 'Branch', render: (t) => branchById[t.branchId]?.name },
                  { key: 'type', header: 'Type', render: (t) => TXN_TYPES[t.type] },
                  { key: 'net', header: 'Net wt', align: 'right', sort: (t) => t.netWeight, render: (t) => <span className="num">{grams(t.netWeight)}</span> },
                  { key: 'amount', header: 'Amount', align: 'right', sort: (t) => t.amount, render: (t) => <Text size="sm" fw={600} className="num" td={t.status === 'cancelled' ? 'line-through' : undefined}>{inr(t.amount)}</Text> },
                  { key: 'margin', header: 'Margin', align: 'right', hidden: !superAdmin, render: (t) => (Number(t.marginAmount) ? <Text size="sm" className="num" c="orange.8">{inr(t.marginAmount)}</Text> : <Text size="sm" c="dimmed">—</Text>) },
                  { key: 'gst', header: 'GST', align: 'right', hidden: !isAdmin, render: (t) => (Number(t.gstAmount) ? <span className="num">{inr(t.gstAmount)}</span> : <Text size="sm" c="dimmed">—</Text>) },
                  {
                    key: 'status', header: 'Status', mobile: 'badge',
                    render: (t) => (
                      <Tooltip label={t.cancelReason || ''} disabled={t.status === 'paid' || !t.cancelReason} multiline w={240}>
                        <Badge color={t.status === 'paid' ? 'green' : 'gray'}>{t.status === 'paid' ? 'Paid' : 'Cancelled'}</Badge>
                      </Tooltip>
                    ),
                  },
                  {
                    key: 'print', header: '', align: 'right',
                    render: (t) => (
                      <Tooltip label="Print bill">
                        <ActionIcon variant="default" component="a" href={`/print/bill/${t.id}`} target="_blank" aria-label="Print bill"><IconPrinter size={16} /></ActionIcon>
                      </Tooltip>
                    ),
                  },
                ]}
              />
            </Card>
          </Tabs.Panel>

          <Tabs.Panel value="estimates">
            <Card padding={0}>
              <DataTable
                rows={ests}
                initialSort={{ key: 'date', dir: 'desc' }}
                empty={<Empty icon={IconFileInvoice} title="No estimates yet" />}
                columns={[
                  { key: 'no', header: 'Estimate #', render: (e) => <Text className="mono">{e.estNo}</Text> },
                  { key: 'date', header: 'Date', sort: (e) => e.createdAt, render: (e) => fmtDateTime(e.createdAt) },
                  { key: 'branch', header: 'Branch', render: (e) => branchById[e.branchId]?.name },
                  { key: 'total', header: 'Total', align: 'right', render: (e) => inr(e.total) },
                  { key: 'status', header: 'Status', render: (e) => <StatusBadge status={ESTIMATE_STATUS[e.status]} /> },
                  {
                    key: 'print', header: '', align: 'right',
                    render: (e) => (
                      <ActionIcon variant="default" component="a" href={`/print/estimate/${e.id}`} target="_blank" aria-label="Print estimate"><IconPrinter size={16} /></ActionIcon>
                    ),
                  },
                ]}
              />
            </Card>
          </Tabs.Panel>

          <Tabs.Panel value="visits">
            <Grid gutter="lg">
              <Grid.Col span={{ base: 12, md: 6 }}>
                <SectionCard title="Visits" icon={IconWalk} padding={0}>
                  <DataTable
                    rows={visits}
                    pageSize={8}
                    minWidth={360}
                    initialSort={{ key: 'date', dir: 'desc' }}
                    empty={<Empty title="No visits" />}
                    columns={[
                      { key: 'date', header: 'Date', sort: (v) => v.createdAt, render: (v) => fmtDateTime(v.createdAt) },
                      { key: 'branch', header: 'Branch', render: (v) => branchById[v.branchId]?.name },
                      { key: 'gold', header: 'Brought gold', render: (v) => (v.broughtGold ? <Badge color="green">Yes</Badge> : <Badge color="gray">No</Badge>) },
                    ]}
                  />
                </SectionCard>
              </Grid.Col>
              <Grid.Col span={{ base: 12, md: 6 }}>
                <SectionCard title="Enquiries" icon={IconMessageQuestion} padding={0}>
                  <DataTable
                    rows={enquiries}
                    pageSize={8}
                    minWidth={360}
                    empty={<Empty title="No enquiries" />}
                    columns={[
                      { key: 'date', header: 'Date', render: (e) => fmtDate(e.createdAt) },
                      { key: 'gold', header: 'Gold', render: (e) => [e.intake?.ornamentType, e.intake?.grossWeight ? `~${e.intake.grossWeight} g` : '', e.intake?.pieces ? `${e.intake.pieces} pcs` : ''].filter(Boolean).join(' · ') || '—' },
                      { key: 'note', header: 'Note', render: (e) => e.note || '—' },
                      { key: 'status', header: 'Status', render: (e) => <Badge color={e.status === 'open' ? 'blue' : e.outcome === 'Sold with us' ? 'green' : 'gray'} variant={e.status === 'open' ? 'filled' : 'light'}>{e.status === 'open' ? 'Open' : e.outcome ?? 'Closed'}</Badge> },
                    ]}
                  />
                </SectionCard>
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="renewals">
            <Card padding={0}>
              <DataTable
                rows={renewals}
                columns={[
                  { key: 'no', header: 'RN #', render: (r) => <Text className="mono">{r.rnNo}</Text> },
                  { key: 'date', header: 'Date', render: (r) => fmtDate(r.createdAt) },
                  { key: 'inst', header: 'Institution', render: (r) => r.institution },
                  { key: 'payoff', header: 'Payoff', align: 'right', render: (r) => inr(r.payoff) },
                  { key: 'status', header: 'Status', render: (r) => <StatusBadge status={RENEWAL_STATUS[r.status]} /> },
                ]}
              />
            </Card>
          </Tabs.Panel>
        </Tabs>
      </Stack>

      {editing && <EditCustomerModal customer={c} opened onClose={() => setEditing(false)} />}
      <FormModal opened={blacklisting} onClose={() => setBlacklisting(false)} title={`Blacklist ${c.name}`} size="md">
        <Stack>
          <Text size="sm" c="dimmed">A blacklisted customer cannot sell gold or get an estimate at any branch until head office removes them.</Text>
          <TextInput label="Reason" withAsterisk placeholder="e.g. fake gold, ID mismatch" value={reason} onChange={(e) => setReason(e.currentTarget.value)} data-autofocus />
          <Group justify="flex-end" grow>
            <Button variant="default" onClick={() => setBlacklisting(false)}>Cancel</Button>
            <Button
              color="red"
              disabled={!reason.trim()}
              loading={block.loading}
              onClick={async () => {
                if (await block.run(c.id, reason.trim(), user)) setBlacklisting(false);
              }}
            >
              Blacklist
            </Button>
          </Group>
        </Stack>
      </FormModal>
    </>
  );
}
