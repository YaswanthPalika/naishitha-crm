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
  staff: [],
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
