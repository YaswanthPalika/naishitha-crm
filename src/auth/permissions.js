// Who can do what. Keep every role check in the app going through `can()`.

const MANAGER = [
  'bill.convert',
  'bill.cancel',
  'funds.manage',
  'renewal.close',
  'recovery.manage',
  'customer.status',
  'team.view',
];

const ROLE_PERMISSIONS = {
  admin: ['*'],
  manager: MANAGER,
  staff: MANAGER, // old data: staff and managers are the same role now
};

/**
 * Admin-only permissions (implicitly granted by '*'):
 * history.view (past days' bills, estimates, customers, registers),
 * branches.manage, users.manage, rates.manage, renewal.decide,
 * recovery.writeoff, bill.cancel.past, data.reset
 */
export function can(user, permission) {
  if (!user) return false;
  const perms = ROLE_PERMISSIONS[user.role] ?? [];
  return perms.includes('*') || perms.includes(permission);
}

// Pages only head office can open (the rest are shared with branch users).
const HEAD_OFFICE_PATHS = [
  '/admin', '/settings', '/inventory', '/bills', '/cash-register', '/blacklist', '/reports', '/audit',
  '/ornaments', '/company', '/leads', '/renewals',
];

// Pages for head office and branch managers (not staff), with the permission that opens them.
const MANAGER_PATHS = { '/recovery': 'recovery.manage', '/funds': 'funds.manage' };

/** Whether this user may open the page at `path` (used to decide where to land after signing in). */
export function canOpenPath(user, path) {
  if (!user || !path || path === '/login') return false;
  const under = (p) => path === p || path.startsWith(`${p}/`);
  const managerPath = Object.keys(MANAGER_PATHS).find(under);
  if (managerPath) return can(user, MANAGER_PATHS[managerPath]);
  return !HEAD_OFFICE_PATHS.some(under) || can(user, 'branches.manage');
}
