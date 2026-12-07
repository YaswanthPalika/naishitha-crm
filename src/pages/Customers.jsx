import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Avatar, Badge, Button, Card, Group, SegmentedControl, Select, SimpleGrid, Text, TextInput, Tooltip, ActionIcon } from '@mantine/core';
import { IconBan, IconDownload, IconIdBadge2, IconSearch, IconUserPlus, IconUsers, IconUserStar, IconWalk } from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData } from '../data/hooks';
import { inScope, isGstBill, isToday, isTodayCustomer, kycComplete } from '../data/selectors';
import { downloadCsv, fmtDate, fmtDateTime, initials, inr } from '../lib/format';
import { DataTable } from '../components/DataTable';
import { Empty, PageHeader, SectionCard, StatCard } from '../components/ui';

export default function Customers() {
  const { branchId, can, gstOnly } = useAuth();
  const history = can('history.view');
  const navigate = useNavigate();
  const d = useData('customers', 'transactions', 'branches');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [kyc, setKyc] = useState('all');

  const stats = useMemo(() => {
    const m = {};
    for (const t of d.transactions) {
      if (t.status !== 'paid') continue;
      if (!history && !isToday(t.createdAt)) continue; // branch users: today's bills only
      if (gstOnly && !isGstBill(t)) continue; // GST admin: GST bills only
      m[t.customerId] ??= { count: 0, amount: 0 };
      m[t.customerId].count += 1;
      m[t.customerId].amount += t.amount;
    }
    return m;
  }, [d.transactions, history, gstOnly]);
  const branchById = useMemo(() => Object.fromEntries(d.branches.map((b) => [b.id, b])), [d.branches]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return inScope(d.customers, branchId).filter((c) => {
      if (!history && !isTodayCustomer(c)) return false;
      if (gstOnly && !stats[c.id]) return false; // GST admin: customers with a GST bill only
      if (status !== 'all' && c.status !== status) return false;
      if (kyc === 'pending' && kycComplete(c)) return false;
      if (kyc === 'complete' && !kycComplete(c)) return false;
      if (kyc === 'blacklisted' && !c.blacklisted) return false;
      if (!term) return true;
      return [c.name, c.mobile, c.altMobile, c.code, c.city, c.area].some((v) => v?.toLowerCase().includes(term));
    });
  }, [d.customers, branchId, q, status, kyc, history, gstOnly, stats]);

  // Summary over everyone this user may see (ignores search / filters).
  const summary = useMemo(() => {
    const all = inScope(d.customers, branchId).filter((c) => (history || isTodayCustomer(c)) && (!gstOnly || stats[c.id]));
    const monthStart = dayjs().startOf('month');
    return {
      total: all.length,
      fresh: all.filter((c) => (history ? dayjs(c.createdAt).isAfter(monthStart) : isToday(c.createdAt))).length,
      kycPending: all.filter((c) => !kycComplete(c)).length,
      blacklisted: all.filter((c) => c.blacklisted).length,
    };
  }, [d.customers, branchId, history, gstOnly, stats]);

  const exportCsv = () =>
    downloadCsv('customers.csv', [
      ['Code', 'Name', 'Mobile', 'Area', 'City', 'Home branch', 'Status', 'KYC', 'Bills', 'Total payout', 'Last visit', 'Customer since'],
      ...rows.map((c) => [
        c.code, c.name, c.mobile, c.area, c.city, branchById[c.branchId]?.name, c.status, kycComplete(c) ? 'Complete' : 'Pending',
        stats[c.id]?.count ?? 0, stats[c.id]?.amount ?? 0, fmtDateTime(c.lastVisitAt), fmtDate(c.createdAt),
      ]),
    ]);

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle={
          !history
            ? "Customers who registered or visited today. To serve a returning customer, search their mobile on New walk-in."
            : branchId
              ? 'Customers registered at this branch.'
              : 'Customers across all branches.'
        }
        actions={
          <>
            <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportCsv} disabled={!rows.length}>
              Export
            </Button>
            <Button leftSection={<IconUserPlus size={16} />} component={Link} to="/walk-in">
              New walk-in
            </Button>
          </>
        }
      />

      <SimpleGrid cols={{ base: 2, md: 4 }} mb="lg">
        <StatCard label={history ? 'Customers' : 'Customers today'} value={summary.total} icon={IconUsers} loading={d.loading} hint={branchId ? 'This branch' : history ? 'All branches' : undefined} />
        <StatCard label={history ? 'New this month' : 'New today'} value={summary.fresh} icon={IconUserStar} color="teal" loading={d.loading} />
        <StatCard label="KYC pending" value={summary.kycPending} icon={IconIdBadge2} color={summary.kycPending ? 'orange' : 'gray'} loading={d.loading} hint="Needed before buying gold" />
        <StatCard label="Blacklisted" value={summary.blacklisted} icon={IconBan} color={summary.blacklisted ? 'red' : 'gray'} loading={d.loading} />
      </SimpleGrid>

      <Card mb="lg">
        <Group gap="sm" wrap="wrap">
          <TextInput
            placeholder="Search by name, mobile, code or area"
            leftSection={<IconSearch size={16} />}
            value={q}
            onChange={(e) => setQ(e.currentTarget.value)}
            style={{ flex: 1, minWidth: 200 }}
          />
          <SegmentedControl
            value={status}
            onChange={setStatus}
            data={[
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'all', label: 'All' },
            ]}
          />
          <Select
            w={{ base: '100%', sm: 170 }}
            value={kyc}
            onChange={(v) => setKyc(v ?? 'all')}
            allowDeselect={false}
            data={[
              { value: 'all', label: 'Any KYC' },
              { value: 'complete', label: 'KYC complete' },
              { value: 'pending', label: 'KYC pending' },
              { value: 'blacklisted', label: 'Blacklisted' },
            ]}
          />
        </Group>
      </Card>

      <SectionCard title={`${rows.length} customer(s)`} icon={IconUsers} padding={0}>
        <DataTable
          loading={d.loading}
          rows={rows}
          pageSize={15}
          minWidth={900}
          initialSort={{ key: 'last', dir: 'desc' }}
          onRowClick={(c) => navigate(`/customers/${c.id}`)}
          empty={<Empty icon={IconUsers} title={history ? 'No customers found' : 'No customers yet today'} description={q ? 'Try a different search.' : history ? 'Customers appear here after their first walk-in.' : 'Customers appear here once their walk-in is logged today.'} />}
          columns={[
            {
              key: 'name',
              header: 'Customer',
              mobile: 'title',
              sort: (c) => c.name,
              render: (c) => (
                <Group gap="sm" wrap="nowrap">
                  <Avatar color="gold" radius="xl" size={34}>{initials(c.name)}</Avatar>
                  <div style={{ minWidth: 0 }}>
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm" fw={500} truncate>{c.name}</Text>
                      {c.blacklisted && <Badge color="red" variant="filled" size="xs">Blacklisted</Badge>}
                    </Group>
                    <Text size="xs" c="dimmed" className="mono">{c.code}</Text>
                  </div>
                </Group>
              ),
            },
            { key: 'mobile', header: 'Mobile', render: (c) => <Text size="sm" className="num">{c.mobile}</Text> },
            { key: 'city', header: 'Area / city', mobile: false, sort: (c) => c.city, render: (c) => (<><Text size="sm">{c.area || '—'}</Text><Text size="xs" c="dimmed">{c.city}</Text></>) },
            { key: 'branch', header: 'Home branch', hidden: !!branchId, sort: (c) => branchById[c.branchId]?.name, render: (c) => branchById[c.branchId]?.name },
            {
              key: 'kyc',
              header: 'KYC',
              render: (c) => (kycComplete(c) ? <Badge color="green">Complete</Badge> : <Badge color="orange">Pending</Badge>),
            },
            { key: 'bills', header: history ? 'Bills' : 'Bills today', align: 'right', sort: (c) => stats[c.id]?.count ?? 0, render: (c) => stats[c.id]?.count ?? 0 },
            { key: 'payout', header: history ? 'Total payout' : 'Payout today', align: 'right', sort: (c) => stats[c.id]?.amount ?? 0, render: (c) => <span className="num">{inr(stats[c.id]?.amount ?? 0)}</span> },
            { key: 'last', header: 'Last visit', sort: (c) => c.lastVisitAt, render: (c) => <Text size="sm">{fmtDateTime(c.lastVisitAt)}</Text> },
            { key: 'status', header: 'Status', mobile: 'badge', render: (c) => <Badge color={c.status === 'active' ? 'green' : 'gray'}>{c.status === 'active' ? 'Active' : 'Inactive'}</Badge> },
            {
              key: 'actions',
              header: '',
              align: 'right',
              render: (c) => (
                <Tooltip label="Log a walk-in">
                  <ActionIcon
                    variant="default"
                    aria-label="Walk-in"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/walk-in?mobile=${c.mobile}`);
                    }}
                  >
                    <IconWalk size={16} />
                  </ActionIcon>
                </Tooltip>
              ),
            },
          ]}
        />
      </SectionCard>
    </>
  );
}
