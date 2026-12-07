import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ActionIcon, AppShell, Avatar, Badge, Box, Divider, Group, Indicator, Kbd, Menu,
  NavLink, ScrollArea, Select, Stack, Text, Tooltip, UnstyledButton, useComputedColorScheme, useMantineColorScheme,
} from '@mantine/core';
import { useDisclosure, useHotkeys, useLocalStorage, useMediaQuery } from '@mantine/hooks';
import { Spotlight, spotlight } from '@mantine/spotlight';
import {
  IconBell, IconBuildingStore, IconCalendarCheck, IconCash, IconCashBanknote, IconFileInvoice,
  IconKey, IconLayoutDashboard, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconLifebuoy, IconLogout, IconMail, IconMessageQuestion, IconMoon,
  IconReceipt2, IconSearch, IconSun, IconUserPlus, IconUsers, IconUsersGroup,
  IconChecklist, IconCoins, IconBuildingWarehouse, IconFileDollar, IconCashRegister, IconBan, IconChartBar,
  IconDiamond, IconBuildingBank, IconMenu2,
} from '@tabler/icons-react';
import { useAuth } from '../auth/AuthContext';
import { useData, useStorageSync } from '../data/hooks';
import { billsFor, isToday, isTodayCustomer, hiddenBillNos, registerView } from '../data/selectors';
import { BRAND, roleLabel } from '../config';
import { initials, inr, todayKey } from '../lib/format';
import { useAlerts } from './useAlerts';
import { ChangePasswordModal } from './ChangePasswordModal';
import { Logo } from './Logo';
import { GoldRates } from './GoldRates';
import { CalculatorButton } from './Calculator';

function navSections(can, counts) {
  const headOffice = can('branches.manage'); // super admin and admin
  if (headOffice) {
    return [
      {
        label: 'Operations',
        items: [
          { to: '/', label: 'Dashboard', icon: IconLayoutDashboard, exact: true },
          { to: '/admin/approvals', label: 'Approvals', icon: IconChecklist, badge: counts.pendingSales, badgeColor: 'orange' },
          { to: '/admin/payments', label: 'Payments', icon: IconCashBanknote, badge: counts.toPay, badgeColor: 'green' },
          { to: '/settings', label: 'Gold rate', icon: IconCoins },
          { to: '/inventory', label: 'Gold inventory', icon: IconBuildingWarehouse },
          { to: '/recovery', label: 'Recovery', icon: IconLifebuoy, badge: counts.openRecovery, badgeColor: 'red' },
          { to: '/funds', label: 'Funds', icon: IconCash },
        ],
      },
      {
        label: 'CRM',
        items: [
          { to: '/customers', label: 'Customers', icon: IconUsers },
          { to: '/transactions', label: 'Transactions', icon: IconReceipt2 },
          { to: '/bills', label: 'Bills', icon: IconFileDollar },
          { to: '/cash-register', label: 'Cash register', icon: IconCashRegister },
          { to: '/blacklist', label: 'Blacklist', icon: IconBan },
        ],
      },
      {
        label: 'Management',
        items: [
          { to: '/admin/branches', label: 'Branches', icon: IconBuildingStore },
          { to: '/admin/users', label: 'Users', icon: IconUsersGroup },
          { to: '/reports', label: 'Reports', icon: IconChartBar },
          { to: '/ornaments', label: 'Ornament master', icon: IconDiamond },
          { to: '/company', label: 'Company settings', icon: IconBuildingBank },
        ],
      },
      {
        label: 'Workspace',
        items: [
          { to: '/walk-in', label: 'New walk-in', icon: IconUserPlus },
          { to: '/estimates', label: 'Estimates', icon: IconFileInvoice },
          { to: '/enquiries', label: 'Enquiries', icon: IconMessageQuestion, badge: counts.followUps },
          { to: '/attendance', label: 'Attendance', icon: IconCalendarCheck },
          { to: '/mailbox', label: 'Mailbox', icon: IconMail, badge: counts.unread },
        ],
      },
    ];
  }
  return [
    {
      label: 'Overview',
      items: [{ to: '/', label: 'Dashboard', icon: IconLayoutDashboard, exact: true }],
    },
    {
      label: 'Counter',
      items: [
        { to: '/walk-in', label: 'New walk-in', icon: IconUserPlus },
        { to: '/estimates', label: 'Estimates', icon: IconFileInvoice },
        { to: '/enquiries', label: 'Enquiries', icon: IconMessageQuestion, badge: counts.followUps },
        { to: '/transactions', label: 'Transactions', icon: IconReceipt2 },
        { to: '/customers', label: 'Customers', icon: IconUsers },
      ],
    },
    {
      label: 'Branch',
      items: [
        ...(can('funds.manage') ? [{ to: '/funds', label: 'Funds', icon: IconCash }] : []),
        ...(can('recovery.manage') ? [{ to: '/recovery', label: 'Recovery', icon: IconLifebuoy, badge: counts.openRecovery, badgeColor: 'red' }] : []),
        { to: '/attendance', label: 'Attendance', icon: IconCalendarCheck },
        { to: '/mailbox', label: 'Mailbox', icon: IconMail, badge: counts.unread },
      ],
    },
  ];
}

/** Phones: the most used pages one tap away, plus the full menu. */
function BottomNav({ can, counts, onMenu, isActive }) {
  const headOffice = can('branches.manage');
  const items = headOffice
    ? [
        { to: '/', label: 'Home', icon: IconLayoutDashboard, exact: true },
        { to: '/admin/approvals', label: 'Approvals', icon: IconChecklist, badge: counts.pendingSales },
        { to: '/admin/payments', label: 'Payments', icon: IconCashBanknote, badge: counts.toPay },
        { to: '/bills', label: 'Bills', icon: IconFileDollar },
      ]
    : [
        { to: '/', label: 'Home', icon: IconLayoutDashboard, exact: true },
        { to: '/walk-in', label: 'Walk-in', icon: IconUserPlus },
        { to: '/transactions', label: 'Bills', icon: IconReceipt2 },
        { to: '/customers', label: 'Customers', icon: IconUsers },
      ];
  return (
    <nav className="bottom-nav" aria-label="Quick navigation">
      {items.map((item) => (
        <UnstyledButton key={item.to} component={Link} to={item.to} className="bottom-nav-item" data-active={isActive(item) || undefined}>
          <Indicator disabled={!item.badge} label={item.badge} size={16} color="orange" offset={2}>
            <item.icon size={22} stroke={1.7} />
          </Indicator>
          <span>{item.label}</span>
        </UnstyledButton>
      ))}
      <UnstyledButton className="bottom-nav-item" onClick={onMenu}>
        <IconMenu2 size={22} stroke={1.7} />
        <span>Menu</span>
      </UnstyledButton>
    </nav>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  const time = now.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
  const date = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short' });
  return (
    <Box ta="right" visibleFrom="xl" style={{ lineHeight: 1.15 }}>
      <Text fw={600} size="sm" className="num">{time}</Text>
      <Text size="xs" c="dimmed">{date}</Text>
    </Box>
  );
}

/** Header chip: cash in today's register(s). Managers see their branch; head office sees the total of the branches in view. */
function FundsChip() {
  const { isAdmin, branchId, can, gstOnly } = useAuth();
  const d = useData('branches', 'registers', 'cash', 'transactions');
  const today = todayKey();
  if (!isAdmin && !can('funds.manage')) return null;
  const hidden = hiddenBillNos(d.transactions, gstOnly);
  const branches = d.branches.filter((b) => b.active && (!branchId || b.id === branchId));
  const rows = branches.map((b) => ({ b, s: registerView(d.registers, d.cash, b.id, today, hidden) }));
  const total = rows.reduce((t, r) => t + (r.s.register ? r.s.balance : 0), 0);
  const notOpen = rows.filter((r) => !r.s.register).length;
  const single = rows.length === 1;

  // Goes straight to the Funds page (no popup).
  return (
    <Tooltip label={notOpen ? `${notOpen} register${notOpen === 1 ? '' : 's'} not open today` : 'Open Funds'}>
      <UnstyledButton component={Link} to="/funds" className="hdr-chip hdr-chip--funds" aria-label="Today's funds">
        <Indicator disabled={!notOpen} color="orange" size={8} offset={2}>
          <IconCash size={18} stroke={1.7} className="hdr-chip-icon" />
        </Indicator>
        <span className="hdr-chip-text">
          <span className="hdr-chip-label">{single ? 'Funds today' : 'Total funds'}</span>
          <span className="hdr-chip-value num">{d.loading ? '…' : single && !rows[0].s.register ? 'Not open' : inr(total)}</span>
        </span>
      </UnstyledButton>
    </Tooltip>
  );
}

function BranchSwitcher() {
  const { isAdmin, branchId, setScope, branch } = useAuth();
  const { branches } = useData('branches');
  if (!isAdmin) {
    return (
      <Badge size="lg" variant="light" color="gray" leftSection={<IconBuildingStore size={14} />} visibleFrom="xs" tt="none" fw={500}>
        {branch ? branch.name : '—'}
      </Badge>
    );
  }
  const options = [{ value: 'all', label: 'All branches' }, ...branches.map((b) => ({ value: b.id, label: b.active ? b.name : `${b.name} (inactive)` }))];
  return (
    <>
      <Select
        aria-label="Branch"
        size="sm"
        w={{ sm: 170, lg: 200 }}
        visibleFrom="sm"
        value={branchId ?? 'all'}
        onChange={(v) => setScope(v === 'all' ? null : v)}
        data={options}
        leftSection={<IconBuildingStore size={16} />}
        comboboxProps={{ withinPortal: true }}
        allowDeselect={false}
      />
      {/* Phones: an icon that opens the branch list, to keep the bar uncluttered. */}
      <Menu position="bottom-start" shadow="md">
        <Menu.Target>
          <ActionIcon variant={branchId ? 'light' : 'default'} color="gold" size="lg" hiddenFrom="sm" aria-label="Choose branch">
            <IconBuildingStore size={18} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Show data for</Menu.Label>
          {options.map((o) => (
            <Menu.Item key={o.value} onClick={() => setScope(o.value === 'all' ? null : o.value)} fw={(branchId ?? 'all') === o.value ? 700 : 400}>
              {o.label}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </>
  );
}

function SearchSpotlight() {
  const navigate = useNavigate();
  const { branchId, can, gstOnly } = useAuth();
  const history = can('history.view');
  const data = useData('customers', 'transactions', 'estimates');
  // Branch users can only search today's customers, bills and estimates.
  // The GST admin only finds GST bills and the customers who have one.
  const gstBills = billsFor(data.transactions, gstOnly);
  const gstCustomerIds = new Set(gstBills.map((t) => t.customerId));
  const customers = gstOnly ? data.customers.filter((c) => gstCustomerIds.has(c.id)) : history ? data.customers : data.customers.filter(isTodayCustomer);
  const transactions = history ? gstBills : data.transactions.filter((t) => isToday(t.createdAt));
  const estimates = history ? data.estimates : data.estimates.filter((e) => isToday(e.createdAt));
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const scoped = (rows) => (branchId ? rows.filter((r) => r.branchId === branchId) : rows);
  const custResults = q.length < 2 ? [] : customers.filter((c) => [c.name, c.mobile, c.code].some((v) => v.toLowerCase().includes(q))).slice(0, 6);
  const billResults = q.length < 2 ? [] : scoped(transactions).filter((t) => t.billNo.toLowerCase().includes(q)).slice(0, 4);
  const estResults = q.length < 2 ? [] : scoped(estimates).filter((e) => e.estNo.toLowerCase().includes(q)).slice(0, 4);
  const byId = Object.fromEntries(data.customers.map((c) => [c.id, c]));

  return (
    <Spotlight.Root query={query} onQueryChange={setQuery} shortcut={['mod + K', '/']} scrollable maxHeight={420}>
      <Spotlight.Search placeholder={history ? 'Search customers, mobiles, bill or estimate numbers…' : "Search today's customers, bills and estimates…"} leftSection={<IconSearch size={18} />} />
      <Spotlight.ActionsList>
        {q.length < 2 && <Spotlight.Empty>Type at least 2 characters</Spotlight.Empty>}
        {q.length >= 2 && !custResults.length && !billResults.length && !estResults.length && <Spotlight.Empty>No results</Spotlight.Empty>}
        {custResults.length > 0 && (
          <Spotlight.ActionsGroup label="Customers">
            {custResults.map((c) => (
              <Spotlight.Action key={c.id} label={c.name} description={`${c.mobile} · ${c.code} · ${c.city || '—'}`} onClick={() => navigate(`/customers/${c.id}`)} leftSection={<Avatar size="sm" color="gold">{initials(c.name)}</Avatar>} />
            ))}
          </Spotlight.ActionsGroup>
        )}
        {billResults.length > 0 && (
          <Spotlight.ActionsGroup label="Bills">
            {billResults.map((t) => (
              <Spotlight.Action key={t.id} label={t.billNo} description={byId[t.customerId]?.name} onClick={() => window.open(`/print/bill/${t.id}`, '_blank')} leftSection={<IconReceipt2 size={18} />} />
            ))}
          </Spotlight.ActionsGroup>
        )}
        {estResults.length > 0 && (
          <Spotlight.ActionsGroup label="Estimates">
            {estResults.map((e) => (
              <Spotlight.Action key={e.id} label={e.estNo} description={byId[e.customerId]?.name} onClick={() => window.open(`/print/estimate/${e.id}`, '_blank')} leftSection={<IconFileInvoice size={18} />} />
            ))}
          </Spotlight.ActionsGroup>
        )}
      </Spotlight.ActionsList>
    </Spotlight.Root>
  );
}

export function Layout() {
  const [opened, { toggle, close }] = useDisclosure();
  const [pwdOpen, pwd] = useDisclosure(false);
  const { user, logout, can, branch, isAdmin } = useAuth();
  useStorageSync();
  const { alerts, counts } = useAlerts();
  const location = useLocation();
  const navigate = useNavigate();
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light');
  const isMac = useMediaQuery('(pointer: fine)') && typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
  const isDesktop = useMediaQuery('(min-width: 48em)', true, { getInitialValueInEffect: false });
  const [collapsed, setCollapsed] = useLocalStorage({ key: 'ngcrm:nav-collapsed', defaultValue: false, getInitialValueInEffect: false });
  const toggleCollapsed = () => setCollapsed((c) => !c);
  useHotkeys([['mod+B', toggleCollapsed]]);
  // Icon-only rail on desktop; the mobile drawer always shows full labels.
  const mini = collapsed && isDesktop;

  useEffect(close, [location.pathname, close]);

  const isActive = (item) => (item.exact ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(item.to + '/'));

  return (
    <AppShell
      header={{ height: { base: 94, sm: 64 } }}
      navbar={{ width: mini ? 72 : 248, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding={{ base: 'sm', sm: 'md' }}
      transitionDuration={200}
    >
      <AppShell.Header>
        <Group h={64} px="md" justify="space-between" wrap="nowrap" gap="sm">
          <Group gap="sm" wrap="nowrap">
            <Tooltip
              label={isDesktop ? `${mini ? 'Expand' : 'Collapse'} sidebar (${isMac ? '⌘' : 'Ctrl'}+B)` : opened ? 'Close menu' : 'Open menu'}
              position="bottom-start"
            >
              <UnstyledButton
                className="logo-toggle"
                onClick={isDesktop ? toggleCollapsed : toggle}
                aria-label={isDesktop ? (mini ? 'Expand sidebar' : 'Collapse sidebar') : 'Toggle navigation'}
                aria-expanded={isDesktop ? !mini : opened}
              >
                <span className="logo-toggle-mark">
                  <Logo size={34} radius={0} />
                </span>
                <span className="logo-toggle-icon">
                  {(isDesktop ? mini : !opened) ? <IconLayoutSidebarLeftExpand size={20} stroke={1.8} /> : <IconLayoutSidebarLeftCollapse size={20} stroke={1.8} />}
                </span>
              </UnstyledButton>
            </Tooltip>
            <UnstyledButton component={Link} to="/" visibleFrom="lg" style={{ lineHeight: 1.1 }}>
              <Text fw={700}>{BRAND.name}</Text>
              <Text size="xs" c="dimmed">{BRAND.tagline}</Text>
            </UnstyledButton>
            <BranchSwitcher />
          </Group>

          <Group gap={8} wrap="nowrap">
            <Box visibleFrom="sm">
              <GoldRates />
            </Box>
            <FundsChip />
            <Clock />
            <CalculatorButton />

            <Menu width={320} position="bottom-end" shadow="md">
              <Menu.Target>
                <Indicator label={alerts.length} size={16} disabled={!alerts.length} color="red" offset={4}>
                  <ActionIcon variant="default" size="lg" aria-label="Notifications">
                    <IconBell size={18} />
                  </ActionIcon>
                </Indicator>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Needs attention</Menu.Label>
                {alerts.length === 0 && (
                  <Text size="sm" c="dimmed" px="sm" py="xs">
                    You're all caught up.
                  </Text>
                )}
                {alerts.map((a) => (
                  <Menu.Item key={a.id} onClick={() => navigate(a.to)} leftSection={<Box w={8} h={8} style={{ borderRadius: 8, background: `var(--mantine-color-${a.color}-6)` }} />}>
                    <Text size="sm">{a.title}</Text>
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>


            <Menu width={240} position="bottom-end" shadow="md">
              <Menu.Target>
                <UnstyledButton aria-label={`Account: ${user.name}`} style={{ borderRadius: '50%' }}>
                  <Avatar color="gold" radius="xl" size={36}>
                    {initials(user.name)}
                  </Avatar>
                </UnstyledButton>
              </Menu.Target>
              <Menu.Dropdown>
                <Box px="sm" py={6}>
                  <Text size="sm" fw={600}>{user.name}</Text>
                  <Text size="xs" c="dimmed">{roleLabel(user, user)}</Text>
                  <Text size="xs" c="dimmed">
                    @{user.username} · {isAdmin ? 'Head office' : branch?.name}
                  </Text>
                </Box>
                <Menu.Divider />
                <Menu.Item leftSection={<IconSearch size={16} />} rightSection={<Kbd size="xs">{isMac ? '⌘' : 'Ctrl'} K</Kbd>} onClick={() => spotlight.open()}>
                  Search
                </Menu.Item>
                {isAdmin && (
                  <Menu.Item leftSection={<IconKey size={16} />} onClick={pwd.open}>
                    Change password
                  </Menu.Item>
                )}
                <Menu.Item leftSection={scheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />} onClick={() => setColorScheme(scheme === 'dark' ? 'light' : 'dark')}>
                  {scheme === 'dark' ? 'Light mode' : 'Dark mode'}
                </Menu.Item>
                <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={logout}>
                  Sign out
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
        <Box hiddenFrom="sm">
          <GoldRates strip />
        </Box>
      </AppShell.Header>

      <AppShell.Navbar>
        <AppShell.Section grow component={ScrollArea} p="sm" scrollbarSize={6}>
          <Stack gap={mini ? 'xs' : 'md'}>
            {navSections(can, counts).map((section, i) => (
              <div key={section.label}>
                {mini ? (
                  i > 0 && <Divider mb="xs" mx={6} />
                ) : (
                  <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" mb={4} style={{ letterSpacing: 0.5 }}>
                    {section.label}
                  </Text>
                )}
                {section.items.map((item) =>
                  mini ? (
                    <Tooltip key={item.to} label={item.badge ? `${item.label} (${item.badge})` : item.label} position="right" offset={12} openDelay={0}>
                      <NavLink
                        component={Link}
                        to={item.to}
                        aria-label={item.label}
                        active={isActive(item)}
                        variant="light"
                        h={42}
                        style={{ borderRadius: 'var(--mantine-radius-md)', justifyContent: 'center' }}
                        styles={{ section: { marginInlineEnd: 0 }, body: { display: 'none' } }}
                        leftSection={
                          <Indicator disabled={!item.badge} color={item.badgeColor ?? 'gold'} size={8} offset={2}>
                            <item.icon size={20} stroke={1.7} />
                          </Indicator>
                        }
                      />
                    </Tooltip>
                  ) : (
                    <NavLink
                      key={item.to}
                      component={Link}
                      to={item.to}
                      label={item.label}
                      active={isActive(item)}
                      leftSection={<item.icon size={18} stroke={1.7} />}
                      rightSection={item.badge ? <Badge size="sm" variant="filled" color={item.badgeColor ?? 'gold'} circle={item.badge < 10}>{item.badge}</Badge> : null}
                      variant="light"
                      style={{ borderRadius: 'var(--mantine-radius-md)' }}
                      fw={500}
                    />
                  ),
                )}
              </div>
            ))}
          </Stack>
        </AppShell.Section>
        {!mini && (
          <>
            <Divider />
            <AppShell.Section p="sm">
              <Text size="xs" c="dimmed" ta="center">
                Demo data · stored in this browser
              </Text>
            </AppShell.Section>
          </>
        )}
      </AppShell.Navbar>

      <AppShell.Main>
        <Box maw={1400} mx="auto">
          <Outlet />
        </Box>
      </AppShell.Main>

      <BottomNav can={can} counts={counts} onMenu={toggle} isActive={isActive} />
      <SearchSpotlight />
      {isAdmin && <ChangePasswordModal opened={pwdOpen} onClose={pwd.close} />}
    </AppShell>
  );
}
